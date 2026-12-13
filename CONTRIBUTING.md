# Contributing to repo-pulse

Thank you for looking. This page says how to get it running, what a change
has to pass, and the few rules that are not up for discussion.

## Getting started

You need Node 22.13 or newer, [pnpm](https://pnpm.io) and git.

```sh
pnpm install
pnpm build
node packages/server/dist/bin/repo-pulse.js demo
```

The demo runs the whole dashboard on invented data, next to a real
repo-pulse if you have one. It needs no token and asks GitHub for nothing,
so it is the place to try a change.

While working on the page, run a server and Vite side by side. Vite serves
the page at `http://127.0.0.1:5173` with hot reload and passes `/api` on to
port 4242, so give it the demo there (or a real repo-pulse, if one runs):

```sh
node packages/server/dist/bin/repo-pulse.js demo --port 4242 --no-open
pnpm --filter @repo-pulse/web dev
```

## The layout

| Folder            | What it holds                                                          |
| ----------------- | ---------------------------------------------------------------------- |
| `packages/shared` | The types and small functions that the server and the page both use    |
| `packages/server` | The local server: sync, cache, API, the command line, the integrations |
| `packages/web`    | The page: React, Vite, Tailwind                                        |
| `e2e`             | The end-to-end tests, and the script that takes the README's pictures  |
| `docs`            | Guides, and the design documents under `docs/design`                   |

[DESIGN.md](DESIGN.md) explains how the parts work together.
[docs/design/DIRECTION.md](docs/design/DIRECTION.md) is the design the page
follows: read it before changing how anything looks.

## Before you commit

```sh
pnpm check   # format, lint, types, tests with coverage, build
pnpm e2e     # a real browser against the demo, with axe
```

Both have to pass. `pnpm check` fails when coverage of the server or the
shared code drops below 85%. `pnpm e2e` needs a build, which `pnpm check`
has just made.

If you changed how a view looks, take the README's pictures again with
`pnpm screenshots`.

## Commits

- **One logical change per commit.** If the summary needs an "and", it is
  two commits.
- **Code and its tests together**, in the same commit.
- **Every commit is green**: it lints, typechecks, passes the tests and
  builds. No work-in-progress commits.
- **[Conventional Commits](https://www.conventionalcommits.org)**:
  `type(scope): imperative summary`, at most 72 characters. Types: `feat`,
  `fix`, `test`, `refactor`, `perf`, `style`, `docs`, `build`, `ci`,
  `chore`. Scopes: `server`, `web`, `shared`, `sync`, `git`, `github`,
  `stats`, `ui`, `cli`, `security`, `demo`, `claude`, `mcp`, `preflight`,
  `telegram`.
- **The body says why**, not what: the diff already says what.
- **A mistake is fixed in a new `fix:` commit**, not by rewriting history.
- No emojis and no "generated with" lines in commit messages.

## Rules that do not bend

These are what make repo-pulse safe to run next to private work. A change
that breaks one of them is not merged, however useful it is.

1. **Never real data.** No real repository names, user names, comments,
   paths or anything else from a real account: not in the code, not in
   fixtures, not in screenshots, not in commit messages. Tests use invented
   fixtures and temporary git repositories. Pictures come from the demo.
2. **Read-only.** repo-pulse never writes to GitHub and never changes a
   repository on disk. No mutation, no REST call other than `GET`, no git
   command that writes.
3. **The token stays in memory.** It never reaches the disk, the database, a
   log, an error message or the page.
4. **Localhost only.** The server binds to `127.0.0.1`, and checks `Host`
   and `Origin` on every request.
5. **No message contents.** From Claude Code's transcripts only metadata is
   kept. Prompts, answers, file contents and tool input and output are never
   stored or shown.
6. **Nothing stray.** No build output, caches, databases, coverage or `.env`
   files in a commit.

[SECURITY.md](SECURITY.md) explains each of these, and how to report a
problem.

## Design

- State is never shown by colour alone, and colour is used for state only.
- Every problem the page shows comes with the next step.
- No streak counters and nothing that nags: progress is shown as history.
- A new chart is titled as the question it answers and has a table view.
- Everything works from the keyboard, and passes axe in light and in dark.
