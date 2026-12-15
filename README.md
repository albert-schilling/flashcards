# Flashcards

A web app to memorize Cards made from the AI modeling lessons, in English with German translations. It runs in the browser, with no backend: [albert-schilling.github.io/flashcards](https://albert-schilling.github.io/flashcards/).

## Built by the Factory

The code is written by [the Factory](https://github.com/albert-schilling/factory), an agent workflow that turns one issue into one pull request and stops whenever it needs a person. A person:

1. Writes an issue from the [template](.github/ISSUE_TEMPLATE/task.md) and labels it `ready-for-agent`.
2. Runs `/factory <issue>` in Claude Code.
3. Reviews the Alignment Document (the plan) at the planned Stop, before any test or code is written.
4. Reviews and merges the pull request. The Factory never merges.

Each run ends with a retro that improves the harness: conventions, checks and the [harness log](docs/harness-log.md). The phases are drawn in the [Factory README](https://github.com/albert-schilling/factory#how-a-run-works).

## Stack

- TypeScript 7 (6 kept only for Nx, #173), React 19 and Vite 8 in `apps/web`; the scripts in `scripts/` are TypeScript that Node runs directly
- Zod 4 for the Card and Deck schema in `libs/cards`
- IndexedDB (through `idb`) for Cards, the Review log and settings
- TanStack Virtual for the long Cards list, lucide-react for icons
- Nx 24 for the monorepo, pnpm, Node 26 or newer
- Vitest with Testing Library and jsdom, Playwright for screenshots
- oxlint and oxfmt for linting and formatting
- GitHub Actions runs `validate` and deploys to GitHub Pages

## Data flow

```mermaid
flowchart LR
  L["Lessons"] -->|made into| D["Deck file (JSON)"]
  D -->|upload, checked by ZDeck| C[("IndexedDB: Cards")]
  E["Card editor"] --> C
  C -->|download| D
  C --> S["Session"]
  R[("IndexedDB: Review log")] -->|picks Cards| S
  S -->|one Review per answer| R
  R --> T["Statistics"]
  R <-->|download, upload| F["Review log file"]
```

Statistics are computed from the Review log, never stored ([ADR 0001](docs/adr/0001-review-log-in-browser.md)).

## User flow

```mermaid
flowchart LR
  H["Home"] -->|Start Session| S["Session"]
  H --> T["Statistics"]
  H --> C["Cards page"]
  H -->|Create Card| E["Card editor"]
  C --> P["Card preview"]
  C --> E
  P -->|Edit| E
  P -->|New Session or add to current| S
  S -->|Back or done| H
  T -->|Back| H
  H --> G["Settings: language"]
```

## Design

Screens from the [Figma Make prototype](docs/design/README.md):

<img src="docs/design/screens/home-desktop.png" alt="Home, desktop" width="49%"> <img src="docs/design/screens/session-qa-revealed-desktop.png" alt="Session with the answer shown, desktop" width="49%">
<img src="docs/design/screens/statistics-desktop.png" alt="Statistics, desktop" width="49%"> <img src="docs/design/screens/session-qa-mobile.png" alt="Session, mobile" width="20%">

## Run, test, validate

```sh
pnpm install
pnpm --filter @flashcards/web dev   # the app at http://localhost:5173/flashcards/
./scripts/validate.sh               # what CI runs: format check, lint, type check, tests, build
pnpm format                         # fix formatting
```

More commands are in [tooling](docs/conventions/tooling.md).

## Docs

- [Glossary](GLOSSARY.md): the domain terms
- [Conventions](AGENTS.md): tooling, code, pull requests, issues
- [Decision records](docs/adr/)
- [Design](docs/design/README.md)
- [First plan](HANDOFF.md)

## License

[MIT](LICENSE)
