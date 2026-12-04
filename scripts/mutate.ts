#!/usr/bin/env node
// Lists the replacements of a source file that no test of a test file catches.
// Usage: node scripts/mutate.ts <source> <replacements.json> <test file>
// The JSON is an array of { "from", "to" }. Exit code: 0 none survives, 1 some survive, 2 error.
import { spawn } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { constants } from "node:os";
import { dirname, relative, resolve } from "node:path";

const root = resolve(import.meta.dirname, "..");
const baselineFailure = "The tests fail without any replacement";

type TReplacement = { from: string; to: string };

/** `pnpm exec vitest run <file>` from the nearest folder above the test file with a package.json, so that project's Vitest config applies; throws when there is none. */
export function testCommand(testFile: string): { cwd: string; args: string[] } {
  let cwd = dirname(testFile);
  while (!existsSync(resolve(cwd, "package.json"))) {
    if (dirname(cwd) === cwd) throw new Error(`No package.json above ${testFile}`);
    cwd = dirname(cwd);
  }
  return { cwd, args: ["exec", "vitest", "run", relative(cwd, testFile)] };
}

/**
 * Runs the tests once as they are, then once per replacement with only that replacement applied, and returns the replacements whose run still passes, in order.
 * The source is written back after every run, also when a run throws or the process gets SIGINT, SIGTERM or SIGHUP (it then exits with 128 + the signal number); a SIGKILL leaves it changed.
 * Throws before any run when a `from` doesn't occur exactly once, and before any replacement when the tests fail as they are. `to` is inserted literally.
 * `run` resolves true when the tests pass.
 */
export async function mutate({
  source,
  replacements,
  run,
}: {
  source: string;
  replacements: TReplacement[];
  run: () => Promise<boolean>;
}): Promise<TReplacement[]> {
  const original = readFileSync(source, "utf8");
  for (const { from } of replacements) {
    const count = original.split(from).length - 1;
    if (count !== 1) throw new Error(`"${from}" occurs ${count} times in ${source}, not once`);
  }
  if (!(await run())) throw new Error(baselineFailure);

  const handlers = (["SIGINT", "SIGTERM", "SIGHUP"] as const).map((signal) => {
    const handler = () => {
      writeFileSync(source, original);
      process.exit(128 + constants.signals[signal]);
    };
    process.on(signal, handler);
    return [signal, handler] as const;
  });
  const survivors: TReplacement[] = [];
  try {
    for (const replacement of replacements) {
      const { from, to } = replacement;
      writeFileSync(source, original.split(from).join(to));
      try {
        if (await run()) survivors.push(replacement);
      } finally {
        writeFileSync(source, original);
      }
    }
  } finally {
    for (const [signal, handler] of handlers) process.off(signal, handler);
  }
  return survivors;
}

function runTests(testFile: string): Promise<boolean> {
  const { cwd, args } = testCommand(testFile);
  return new Promise((done, fail) => {
    // Through sh: the pnpm file here has no shebang, so spawning it directly fails with ENOEXEC.
    const child = spawn("sh", ["-c", 'pnpm "$@"', "pnpm", ...args], {
      cwd,
      env: { ...process.env, NX_WORKSPACE_ROOT_PATH: root },
      stdio: "ignore",
    });
    child.on("error", fail);
    child.on("exit", (code) => done(code === 0));
  });
}

if (import.meta.main) {
  const [source, replacementsFile, testFile] = process.argv.slice(2);
  if (testFile === undefined) {
    console.error("Usage: node scripts/mutate.ts <source> <replacements.json> <test file>");
    process.exit(2);
  }
  const absoluteTest = resolve(testFile);
  try {
    const replacements = JSON.parse(readFileSync(replacementsFile, "utf8"));
    const survivors = await mutate({ source, replacements, run: () => runTests(absoluteTest) });
    for (const { from, to } of survivors) console.log(`survived: "${from}" -> "${to}"`);
    console.log(`${survivors.length} of ${replacements.length} replacements survived.`);
    process.exit(survivors.length === 0 ? 0 : 1);
  } catch (error) {
    console.error((error as Error).message);
    if ((error as Error).message === baselineFailure) {
      const { cwd, args } = testCommand(absoluteTest);
      console.error(
        `Run it by hand: (cd ${cwd} && NX_WORKSPACE_ROOT_PATH=${root} pnpm ${args.join(" ")})`,
      );
    }
    process.exit(2);
  }
}
