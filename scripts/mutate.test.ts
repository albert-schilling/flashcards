import { spawn } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { constants, tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { afterEach, beforeEach, expect, it } from "vitest";
import { mutate, testCommand } from "./mutate.mjs";

const ORIGINAL = 'export const focusable = "a[href], button, input";\n';
let dir: string;
let source: string;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "mutate-"));
  source = join(dir, "focusable.ts");
  writeFileSync(source, ORIGINAL);
});

afterEach(() => rmSync(dir, { recursive: true, force: true }));

/** A fake test run: records the source text it sees and passes when `passes` says so. */
function recorder(passes: (text: string) => boolean) {
  const seen: string[] = [];
  const run = async () => {
    const text = readFileSync(source, "utf8");
    seen.push(text);
    return passes(text);
  };
  return { seen, run };
}

it("returns only the replacements whose run passes, in order", async () => {
  const { run } = recorder((text) => text.includes("button"));
  const replacements = [
    { from: "a[href]", to: "a" },
    { from: ", button", to: "" },
    { from: ", input", to: "" },
  ];

  const survivors = await mutate({ source, replacements, run });

  expect(survivors).toEqual([replacements[0], replacements[2]]);
});

it("runs once as is, then once per replacement alone, and leaves the source as it was", async () => {
  const { seen, run } = recorder((text) => text === ORIGINAL);
  const replacements = [
    { from: "a[href]", to: "a" },
    { from: ", button", to: "" },
  ];

  await mutate({ source, replacements, run });

  expect(seen).toEqual([
    ORIGINAL,
    'export const focusable = "a, button, input";\n',
    'export const focusable = "a[href], input";\n',
  ]);
  expect(readFileSync(source, "utf8")).toBe(ORIGINAL);
});

it("inserts to literally, without expanding $& or $`", async () => {
  const { seen, run } = recorder(() => true);

  await mutate({ source, replacements: [{ from: "button", to: "$&-$`" }], run });

  expect(seen[1]).toBe('export const focusable = "a[href], $&-$`, input";\n');
});

it("restores the source when a run throws", async () => {
  const { seen, run } = recorder((text) => {
    if (text !== ORIGINAL) throw new Error("run broke");
    return true;
  });

  const result = mutate({ source, replacements: [{ from: ", button", to: "" }], run });

  await expect(result).rejects.toThrow("run broke");
  expect(seen[1]).toBe('export const focusable = "a[href], input";\n');
  expect(readFileSync(source, "utf8")).toBe(ORIGINAL);
});

it.each(["SIGINT", "SIGTERM", "SIGHUP"] as const)(
  "on %s, restores the source and exits with 128 + the signal number",
  async (signal) => {
    const script = `
      import { readFileSync } from "node:fs";
      const { mutate } = await import(${JSON.stringify(pathToFileURL(resolve(import.meta.dirname, "mutate.mjs")).href)});
      const source = ${JSON.stringify(source)};
      await mutate({ source, replacements: [{ from: ", button", to: "" }], run: async () => {
        if (readFileSync(source, "utf8") === ${JSON.stringify(ORIGINAL)}) return true;
        process.stdout.write("mutated\\n");
        await new Promise((done) => setTimeout(done, 10_000));
        return true;
      } });`;
    const child = spawn(process.execPath, ["--input-type=module", "-e", script]);
    let stderr = "";
    child.stderr.on("data", (chunk) => (stderr += chunk));
    const exited = new Promise<number | null>((done) => child.on("exit", (code) => done(code)));
    await new Promise<void>((done, fail) => {
      child.stdout.on("data", (chunk) => String(chunk).includes("mutated") && done());
      child.on("exit", () => fail(new Error(`child exited before the run:\n${stderr}`)));
    });
    expect(readFileSync(source, "utf8")).toBe('export const focusable = "a[href], input";\n');

    child.kill(signal);

    expect(await exited).toBe(128 + constants.signals[signal]);
    expect(readFileSync(source, "utf8")).toBe(ORIGINAL);
  },
  15_000,
);

it.each([
  ["returns", () => true],
  [
    "throws",
    (text: string) => {
      if (text !== ORIGINAL) throw new Error("run broke");
      return true;
    },
  ],
])("leaves no signal handler behind when it %s", async (_, passes) => {
  const signals = ["SIGINT", "SIGTERM", "SIGHUP"] as const;
  const before = signals.map((signal) => process.listenerCount(signal));
  const { seen, run } = recorder(passes);

  await mutate({ source, replacements: [{ from: ", button", to: "" }], run }).catch((error) =>
    expect(error).toEqual(new Error("run broke")),
  );

  expect(seen).toHaveLength(2);
  expect(signals.map((signal) => process.listenerCount(signal))).toEqual(before);
});

it.each([
  ["occurs nowhere", "select"],
  ["occurs twice", ", "],
])("rejects before any run when a from %s, and leaves the source untouched", async (_, from) => {
  const { seen, run } = recorder(() => true);
  const replacements = [
    { from: "a[href]", to: "a" },
    { from, to: "" },
  ];

  await expect(mutate({ source, replacements, run })).rejects.toThrow("not once");

  expect(seen).toEqual([]);
  expect(readFileSync(source, "utf8")).toBe(ORIGINAL);
});

it("rejects before any replacement when the tests fail as they are", async () => {
  const { seen, run } = recorder(() => false);

  await expect(
    mutate({ source, replacements: [{ from: "a[href]", to: "a" }], run }),
  ).rejects.toThrow("The tests fail without any replacement");

  expect(seen).toEqual([ORIGINAL]);
  expect(readFileSync(source, "utf8")).toBe(ORIGINAL);
});

const root = resolve(import.meta.dirname, "..");

it.each([
  ["apps/web/src/Modal.focus.test.tsx", "apps/web", "src/Modal.focus.test.tsx"],
  ["scripts/mutate.test.ts", ".", "scripts/mutate.test.ts"],
])("runs %s with Vitest from %s", (testFile, cwd, path) => {
  const command = testCommand(join(root, testFile));

  expect(resolve(command.cwd)).toBe(resolve(root, cwd));
  expect(command.args).toEqual(["exec", "vitest", "run", path]);
});

it("throws when no folder above the test file has a package.json", () => {
  expect(() => testCommand(join(dir, "focusable.test.ts"))).toThrow("No package.json above");
});
