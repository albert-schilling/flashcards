# Tooling

## Commands

- `pnpm install`: install dependencies.
- `./scripts/validate.sh`: everything CI runs (format check, lint, type check, tests and build, through Nx), so CI, people and the Stop hook run the same thing. Extra arguments go to `nx run-many` (e.g. `--skip-nx-cache`).
- `pnpm format`: format the repository with oxfmt.
- `NX_WORKSPACE_ROOT_PATH=$PWD pnpm exec nx run <project>:<target> --output-style=static`: run one target of one project. Without `static`, Nx hides a failing tool's output behind a log path.
- Test count and names: `NX_WORKSPACE_ROOT_PATH=$PWD pnpm --filter @flashcards/web exec vitest run --reporter=json --outputFile=<file>`, then `jq .numTotalTests <file>` and `jq -r '[.testResults[].assertionResults[].title] | sort[]' <file>` (it sorts inside jq: the worktree guard refuses a shell pipe). Give `<file>` as an absolute path: vitest runs in `apps/web/` and writes a relative one there.
- `node scripts/mutate.ts <source> <replacements.json> <test file>`: applies each replacement alone, runs the test file with Vitest from its project, restores the source and lists the replacements no test catches; exit 0 when none survives, 1 when some do, 2 on an error. The JSON is an array of `{ "from", "to" }`, each `from` once in the source; keep it in the scratchpad. A `kill -9` leaves the source changed.
- Tests of `scripts/`: `NX_WORKSPACE_ROOT_PATH=$PWD pnpm --filter @flashcards/scripts exec vitest run <file>`. `scripts/` is the Nx project `scripts`: `validate` runs its `test` and its `typecheck` (the `.ts` scripts and their tests). Node runs the scripts by stripping types, so `erasableSyntaxOnly` allows only syntax it can strip. There is no root Vitest config; run tests from their project.
- Moved-line count: `git -c color.diff.oldMoved=blue -c color.diff.newMoved=blue -c color.diff.oldMovedAlternative=blue -c color.diff.newMovedAlternative=blue diff origin/main... --color-moved=plain --color-moved-ws=allow-indentation-change --color=always --output=<file>`, then `grep -c $'^\e\\[34m[-+]' <file>`. Run them as two commands: the worktree guard refuses the pipe.

## The Stop hook

At the end of every agent turn, the Stop hook runs `validate` from `.agents/factory.json`. It prints nothing when it passes; when it fails, the agent gets the output and the turn goes on. If the agent's try ends with the same failure, the turn ends anyway and you see the failure: some can't be fixed from the agent's machine.

## The Factory

`/factory <issue>` runs one issue through the Factory, installed by `factory-setup`. Its settings are in `.agents/factory.json`; `factory.schema.json`, next to the Factory's skill, explains each key. Don't edit the Factory's installed files: an update replaces them. Propose changes to it as an issue in the repository it was installed from. An agent may start it too, to run several issues in a row.

## Gotchas

<!-- Tool behaviour that surprised an agent or a person, one line each, with what to do instead. -->

- No corepack here: pnpm is pinned by `packageManager` in `package.json`; install that version yourself.
- pnpm blocks dependency build scripts: allow one in `allowBuilds` in `pnpm-workspace.yaml`.
- `oxlint` exits 1 when it finds no files, so `lint` passes `--no-error-on-unmatched-pattern`; it passes `--deny-warnings` because warnings (like `debugger`) otherwise exit 0.
- `plugins` at the top of `.oxlintrc.json` replaces oxlint's default plugins (typescript, unicorn, oxc) silently, and a rule whose plugin is off does nothing. Add a plugin in an `overrides` entry, which adds to them; it also brings the plugin's default rules. `pnpm exec oxlint --print-config` shows what runs.
- `oxlint --rules` prints nothing in 1.93.0. To check a rule, run `pnpm exec oxlint --<plugin>-plugin -A all -D <plugin>/<rule>` on a scratch file that breaks it (no flag for the default plugins). An unknown rule, or one whose plugin is off, reports nothing and exits 0.
- `nx run-many` exits 0 when no project has a target, so a lost target passes `validate` silently. The root is a project (with `format:check` and `lint`) only because of `"nx": {}` in `package.json`; keep it.
- A new project needs `NX_WORKSPACE_ROOT_PATH=$PWD pnpm exec nx sync` (adds its reference to `tsconfig.json`), or `validate` fails as "out of sync". With an inherited `NX_WORKSPACE_ROOT_PATH`, `nx sync` says "up to date" and writes nothing.
- A project's `tsconfig.json` needs an `include`: without one, Nx hashes the inferred `typecheck` from `production`, which leaves out the tests, so a type error in a test passes on a cache hit.
- A target with no `externalDependencies` input hashes `AllExternalDependencies`, every package in the lockfile; naming `externalDependencies` narrows the key. To see whether something is in a target's cache key, run `NX_WORKSPACE_ROOT_PATH=$PWD pnpm exec nx show target inputs <project>:<target> --check <input>`; the `inputs` list alone doesn't show the implicit ones.
- A workspace package with no dependencies needs `pnpm install --fix-lockfile`: plain `pnpm install` doesn't write its empty importer, and CI's `--frozen-lockfile` then fails.
- Nx generators leave placeholders (`@org/...` names, an MIT `license`, an empty `dependencies`, a sample source and spec) and extras nothing uses (`@nx/js:lib` adds `@swc/helpers`, coverage and `vite`): drop them before committing. The implementer's hook can't delete the sample spec; the test writer does.
- `pnpm screenshot <flow> <folder> [width]` builds the web app, runs a Playwright flow in headless Chromium at `width` pixels (default 1280) and writes `<folder>/<flow>-<shot>.png`. The first run downloads Chromium; `validate` and CI don't run it. The folder is required (until #63), so write it in plans and test plans too: `pnpm screenshot search <folder> 375`. Give each phase and each width its own folder; a second width in the same folder overwrites the first. Run flows one at a time: each run builds `apps/web/dist` and starts its own preview, so parallel runs fail.
- `validate` checks formatting but doesn't fix it: after editing files by hand, run `pnpm format` first.
- `pnpm exec` installs missing or outdated dependencies itself (`verifyDepsBeforeRun` defaults to `install`); to make it fail instead, pass `--config.verify-deps-before-run=error`. Run it from the root: inside a package folder such as `scripts/` it installs there and writes a stray `pnpm-lock.yaml`. Type-check one project with `pnpm exec tsc --build <folder>`.
- `npm pack` lists every file in the tarball and `npm view <package> versions` every version. Pass `--silent` to `npm pack`; `npm view` ignores it, so ask for one field (`npm view <package> version`).
- `tsc <files>` fails with TS5112 when a `tsconfig.json` is present; pass `--ignoreConfig` to check loose files.
- Nx's `@nx/js/typescript` needs TypeScript's JS API, which TypeScript 7 doesn't ship. So `typescript` stays 6 for Nx, and `typescript-7` (an alias) provides the `tsc` that `typecheck` runs: pnpm links the higher version's bin, and `pnpm exec tsc --version` prints 7.x. Editors get 6's language service. Drop the alias once Nx works with 7.
- In a worktree under `.claude/worktrees/`, the guard refuses a shell command it can't prove stays in the worktree: a loop, `$(…)` or heredoc whose text mentions `git` anywhere (a `github.com` URL counts), and heredoc appends or multi-line `sed` that write files. It also refuses some pipes, such as `jq … | sort`; sort inside the tool or write to a file. A plain command, or a short `&&` chain, still runs. Run git as plain separate commands, put scripts in files, and edit files with Edit/Write.
- Moving tests into a `describe` indents them, and oxfmt may then re-wrap a long line, which `--color-moved` shows as changed, not moved. In a pure move, leave such tests outside a `describe`.
- `composite` makes `tsc` emit declarations for test files too, so an exported test helper whose type names an unexported library type (`vi.fn()`'s) fails with TS2883. Give such a helper an explicit return type.
- An inherited `NX_WORKSPACE_ROOT_PATH` points Nx at another checkout: `validate.sh` resets it, but a direct `pnpm exec nx …` in a worktree needs `NX_WORKSPACE_ROOT_PATH=$PWD` in front.
- The Nx cache is shared by all worktrees: a cache hit replays the output of the run that filled it, paths from another worktree included. That is a replay, not a wrong run; `./scripts/validate.sh --skip-nx-cache` runs it again here.
- One test file: `NX_WORKSPACE_ROOT_PATH=$PWD pnpm --filter @flashcards/web exec vitest run src/<file>` (paths relative to the project; `@flashcards/cards` for `libs/cards`).
- Type-check the web app alone: `pnpm --filter @flashcards/web exec tsc --build --force --emitDeclarationOnly`. It also builds `libs/cards`, so it works in a new worktree and sees library changes; `tsc --noEmit` needs a current `libs/cards/dist`.
- The shell is zsh: quote globs in arguments, as in `grep -rn foo --include='*.tsx'`, or zsh fails with "no matches found".
- macOS ships bash 3.2, which mangles `${var/pattern/repl}` when the pattern or replacement holds quotes or brackets. Write a script that rewrites source text in Node.
- The pnpm bin here has no shebang, so `spawn("pnpm")` from Node fails with ENOEXEC. Spawn it through `sh -c 'pnpm "$@"'`, as `scripts/mutate.ts` does.
- The worktree guard reads shell builtins in arguments: `source` in `@flashcards/source` makes it refuse `nx show project @flashcards/source`, and `alias` in a path makes it refuse `mkdir`. It also refuses `git init` and `cd … && git` chains in the scratchpad. To see which projects have a target, run `NX_WORKSPACE_ROOT_PATH=$PWD pnpm exec nx show projects --with-target test`.
- Playwright's `getByLabel` without `exact` matches part of a label and ignores case. Pass `exact: true`. A label that wraps a select also holds its option names, so the German "Thema" finds the select that offers "Mathematics" and `exact: true` finds none; use an anchored regex (`/^Thema/`), as `screenshot.script.ts` does.
- jsdom has no tab order: `fireEvent.keyDown` with Tab moves no focus. A test of Tab or focus order uses `@testing-library/user-event` (`user.tab()`). Other tests keep `fireEvent`.
- To see what a schema in `libs/cards` does, run a one-line script in that project (Node strips the types): `pnpm --filter @flashcards/cards exec node --input-type=module -e 'const { ZCard } = await import("./src/lib/schema.ts"); console.log(ZCard.safeParse({}).error.issues)'`. It runs from the root as one plain command, so the worktree guard lets it run; a `cd` first doesn't carry over in an agent thread.
