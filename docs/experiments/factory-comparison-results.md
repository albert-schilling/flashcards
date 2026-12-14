# Results: Factory against simpler setups

Plan: [factory-comparison.md](factory-comparison.md). Issue #58 (Card editor), base commit a02ea15, run on 2026-11-24, all without the person.

## Setups as run

| Setup                             | Issue copy | PR   | Note                                                                                                                              |
| --------------------------------- | ---------- | ---- | --------------------------------------------------------------------------------------------------------------------------------- |
| 1, Factory, Opus                  | #116       | #124 | As planned.                                                                                                                       |
| 2, Factory, Sonnet only           | #117       | #123 | As planned.                                                                                                                       |
| 3, one agent, Factory phases      | #118       | #121 | As planned; started no agents.                                                                                                    |
| 4, plain prompt                   | #119       | #120 | Not plain: given "Implement issue #119", Opus started the Factory itself and ran all its phases. Kept as a second Factory sample. |
| 4b, plain prompt, Factory blocked | #122       | #125 | Rerun of 4 with `Skill` and `Agent` denied. Started no agents.                                                                    |

All five finished alone: pull request open, CI passing, no question asked.

## Cost and time

From `scripts/session-usage.mjs`. Cost is at API prices.

| Setup | Wall clock | Cost   | Sub-agents | API responses | Tool calls |
| ----- | ---------- | ------ | ---------- | ------------- | ---------- |
| 1     | 33 min     | $9.35  | 11         | 215           | 252        |
| 2     | 24 min     | $13.56 | 10         | 234           | 215        |
| 3     | 15 min     | $4.88  | 0          | 89            | 92         |
| 4     | 34 min     | $9.47  | 11         | 258           | 302        |
| 4b    | 12 min     | $4.09  | 0          | 86            | 100        |

Setup 2 cost the most because of the Stop hook, not because of the model. Its orchestrator started the phase agents in the background, though the adapter says to start them in the foreground, and ended its turn while it waited. Each turn end ran the Stop hook against the worktree, where the first-pass tests were still red. The hook passed on the whole `validate` output, about 242,000 characters, 17 times. Re-reading that context cost about $10 of the $13.56; without it the run would have cost about $3 to $4. Fix: [factory#47](https://github.com/albert-schilling/factory/issues/47).

### Where the cost of setup 1 goes

From the sub-agents' own transcripts:

| Part                            | Model  | Cost  | Time   |
| ------------------------------- | ------ | ----- | ------ |
| Orchestrator (main session)     | Opus   | $2.46 | ~8 min |
| Review, 3 rounds of 2 reviewers | Opus   | $2.84 | 10 min |
| Tests, first pass               | Opus   | $1.59 | 6 min  |
| Planner                         | Opus   | $0.89 | 5 min  |
| Tests, second pass              | Opus   | $0.65 | 2 min  |
| Implementer                     | Sonnet | $0.58 | 3 min  |
| Researcher                      | Sonnet | $0.34 | 1 min  |

Review rounds 2 and 3 cost $1.43 and about 5 minutes, and produced one structural commit. In setup 4, round 1 fixed behaviour (the gap error on a German cloze text, a red border lost under the pointer) and round 2 changed only tests.

## Objective checks

| Setup | Changed lines (PR) | New tests | Tests failing without the code  |
| ----- | ------------------ | --------- | ------------------------------- |
| 1     | +1585 −24          | 77        | 35, and 1 file that can't load  |
| 2     | +1901 −17          | 108       | 54, and 1 file that can't load  |
| 3     | +1323 −26          | 52        | 21, and 2 files that can't load |
| 4     | +1470 −28          | 81        | 22, and 2 files that can't load |
| 4b    | +1035 −24          | 43        | 15, and 2 files that can't load |

All five pass CI. All five are far above the 300-line limit; the issue was too big for one pull request, whatever the setup. Acceptance criteria were not checked by hand in the running app.

## Blind review

Three fresh Opus sessions each reviewed all five changes as A to E, in different orders, with the plan's rubric and only the base and the changes to read. Mean score over the seven criteria, then the rank each reviewer gave:

| Setup | Mean of the three reviewers | Ranks   | Mean rank | Must-fix found, and confirmed                                                                                                  |
| ----- | --------------------------- | ------- | --------- | ------------------------------------------------------------------------------------------------------------------------------ |
| 1     | 4.43                        | 1, 2, 1 | 1.3       | None                                                                                                                           |
| 4b    | 4.10                        | 2, 4, 2 | 2.7       | None                                                                                                                           |
| 4     | 4.14                        | 4, 1, 4 | 3.0       | None                                                                                                                           |
| 3     | 4.00                        | 3, 5, 3 | 3.7       | Uses the ID `"new"` to mean "create", so Create Card opens the stored Card with that ID (2 of 3 reviewers; confirmed in code)  |
| 2     | 3.48                        | 5, 3, 5 | 4.3       | Stores the lesson and English texts untrimmed, behind a test named "trims the ID, the Lesson and the Tags" (2 of 3; confirmed) |

One reviewer also counted the size rule as a must-fix for every change; it is left out above, because it applies to all five.

Findings several setups share: a failed save loses what was typed (1, 3, 4, 4b); the Card type can be changed while editing (1, 3, 4b); copying the schema's ID and gap rules by hand instead of using the schema (3, 4b). Setup 3 also raises the version on a save with no change. Setup 2 departs most from the prototype and adds the most the issue didn't ask for.

The reviewers agreed on the top and the bottom, but not in between: setup 4 was ranked first by one reviewer and fourth by the other two.

## What it shows

- **The Factory on Opus wrote the best change**, ranked first by two of three reviewers, with no must-fix. It cost about twice as much as a single agent and took two to three times as long.
- **A plain Opus agent came second**, with no must-fix, for 44% of the cost and 36% of the time of setup 1.
- **The plan made the difference, not the reviews.** Both Factory runs on Opus researched first, and their Alignment Documents named the code to reuse: the schema (`ZCard`) to check input, and `sameContent` to keep the version when nothing changed. The reviewers praised exactly that. The single-agent setups 3 and 4b copied the schema's ID and gap rules by hand, and setup 3 raised the version on an unchanged save. Setup 2's plan didn't name `sameContent`.
- **The Factory on Sonnet only was worst on quality**: lowest score and a confirmed bug. Its high cost came from the Stop hook (above), not from the model.
- **Following the phases without sub-agents didn't help.** Setup 3 cost about as much as the plain agent, scored lower, and had a confirmed bug.
- **Two Factory runs on Opus differed** (setups 1 and 4: ranks 1.3 and 3.0). One run per setup can't separate a setup's effect from run-to-run noise.
- **Left alone, Opus picks the Factory.** The repository's instructions point to it, and a plain prompt was enough to start it.

## Limits

- One issue, one run per setup, as the plan warned. Setups 1 and 4 show that the noise is about as large as the differences.
- No person: the Factory ran without its Stops, which are one of its safeguards.
- Reviewers didn't run the code or see screenshots; correctness and prototype fidelity are judged from code. The two confirmed bugs were checked by reading the code, not by running it.
- All reviewers are Opus.

## Next

- Don't run the Factory with Sonnet in every phase. Keep research on Sonnet and planning on Opus: the plan is where the quality came from, for about $1.20.
- Cut the Stop hook's output to a summary: [factory#47](https://github.com/albert-schilling/factory/issues/47).
- Keep the reviewers fixing and committing, run another round only after a behavioural fix, and let it review only the fix commits: [factory#48](https://github.com/albert-schilling/factory/issues/48). In setup 1 that would save about $1.40 and 5 minutes.
- Smaller tests and smaller issues: the first test pass is the most expensive agent, and all five pull requests were over 1,000 lines. A test budget in the plan: [factory#38](https://github.com/albert-schilling/factory/issues/38).
- Estimate, not measured: with #47 and #48, a run like setup 1 costs about $7 and takes 25 to 28 minutes.
- To decide between the Factory and a plain agent, run a second and third issue with setups 1 and 4b only. Prefer issues small enough for one pull request.
- Done: #124 merged; the other experiment pull requests, issue copies, branches and worktrees are closed or removed.

## Run 2: issue #177 (explanations), Factory against plain Opus

The second issue the plan asked for, with setups 1 and 4b only. Issue #177 (show and edit the explanation of true_false, numeric and cloze Cards), base commit 95e17d2, run on 2026-12-06, both without the person.

### How it ran

| Setup                          | Issue copy | PR   | Note                                                                                                          |
| ------------------------------ | ---------- | ---- | ------------------------------------------------------------------------------------------------------------- |
| A, plain Opus, Factory blocked | #178       | #180 | `Skill`, `Agent`, `Workflow` and `AskUserQuestion` denied; the transcript shows only Bash, Read, Edit, Write. |
| B, Factory as installed        | #179       | #181 | `AskUserQuestion` denied.                                                                                     |

Changes from run 1: both sessions ran headless (`claude -p --permission-mode auto`, model `claude-opus-5-5`), started by the orchestrator one after the other, not by the person. The experiment docs were hidden in both worktrees (skip-worktree), so neither could read about the test. The orchestrator applied `ready-for-agent` to the copies on the person's instruction. Prompts as in the plan.

Both finished alone: pull request open, CI passing, no question asked.

### Cost, time and output

| Setup | Wall clock | Cost  | Sub-agents | API responses | Tool calls | Code / tests / other changed lines | New tests | Fail without the code | Review rounds |
| ----- | ---------- | ----- | ---------- | ------------- | ---------- | ---------------------------------- | --------- | --------------------- | ------------- |
| A     | 7 min      | $2.91 | 0          | 62            | 89         | 70 / 253 / 36                      | 30        | 20                    | 1, self       |
| B     | 18 min     | $6.37 | 9          | 160           | 227        | 95 / 339 / 36                      | 37        | 30                    | 2             |

Lines leave out harness and docs commits; "other" is the example Deck and the screenshot script. "Fail without the code": the new tests run with every changed non-test file reset to the base.

### Blind review

Three fresh Opus sessions, each with the base and both changes as "change 1" and "change 2" (B and A), in different orders.

| Setup | Scores (mean of 7 criteria) | Mean | Ranks   | Must-fix |
| ----- | --------------------------- | ---- | ------- | -------- |
| B     | 4.57, 4.71, 4.43            | 4.57 | 1, 1, 1 | None     |
| A     | 4.43, 4.43, 4.29            | 4.38 | 2, 2, 2 | None     |

All three found the production code nearly the same and correct in both, meeting every behaviour criterion. They differed on:

- **Tests (B 5, A 4 from all three).** B tests German and the English fallback for all three types, the German preview, and the downloaded Deck after an edit. A tests German numeric and the German preview not at all, and keeping or blanking the explanation only on `cardFromForm`, not through the App. A's main test file is named after the feature but doesn't render `App`, against `code.md`.
- **Design (B 5, A 4).** B's `pickTexts` takes one "is this field optional" predicate; A adds a `type` parameter next to `skipEmpty`.
- **Scope (A 5, B 4).** A is smaller (359 vs 468 lines in the PR); B adds a test that pins the example Deck's data.

### What it shows

- **Same picture as run 1.** The Factory wrote the better change, now ranked first by all three reviewers, for 2.2 times the cost and 2.6 times the time. Neither change had a must-fix.
- **The gap is in the tests, not the code.** The app code was almost the same; the Factory's test plan, written from the acceptance criteria before the code, covered each criterion in each language. The plain run wrote fewer tests, and a third of them pass without the change.
- **Blocking the Factory worked.** With `Skill` and `Agent` denied, the plain run used no agents.
- **Both runs were cheaper than in run 1** (the issue was smaller: about 400 to 500 lines, not 1,000+). The Factory still went over the 300-line limit and kept one pull request, as told.

### Done

#181 is merged (it also closes #93 and #177); #180 and the copy #178 are closed; the worktrees are removed.
