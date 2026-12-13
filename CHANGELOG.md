# Changelog

What changed in repo-pulse, for the people who use it. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and versions
follow [Semantic Versioning](https://semver.org).

## 0.1.0 (not released yet)

The first version.

### The dashboard

- **Overview**: one sentence with three counts, a strip with every
  repository, and three lanes: what needs you, what is moving, and what was
  done this week. Under them, twelve weeks of your commits as a river.
- **Needs you**: review requests, failing checks, conflicts, requested
  changes, unanswered comments, unpushed and uncommitted work, stale pull
  requests, waiting agents and secrets about to be committed. Each one
  comes with its next step, and can be snoozed or dismissed.
- **Repositories**: every repository you work on, with a health score, a
  filter that lives in the address, and a page per repository.
- **Activity**: what happened across your repositories, newest first.
- **Statistics**: a year of commits as a heatmap, where they went, lines
  added and removed, active weeks, hours of the day, languages, how long
  pull requests take, and stars. Every chart has a table view.
- **Weekly review**: one week looked back on, compared with your own recent
  weeks only.
- **Settings**: what is configured, and how each integration stands.
- A command palette, keyboard shortcuts for everything, light and dark
  themes, reduced motion, and a layout that works on a phone.
- Installable as an app, with desktop notifications that are off until you
  turn them on.

### Sync

- Reads GitHub with one read-only token from `gh auth token` or
  `GITHUB_TOKEN`: GraphQL for the bulk, REST with ETags where needed.
- Tracks GitHub's rate limit, slows down before it is reached, and says so
  on the page.
- Finds local clones and reads them by running `git`: branches, unpushed
  and uncommitted work, stashes. It never changes a repository.
- The page paints from a local SQLite cache at once, and updates arrive
  over server-sent events.

### The command line

- `repo-pulse start`, `status`, `open`, and `install` / `uninstall` to
  start at login without admin rights.
- `rp`: what needs you, from the terminal, with `--json` on every form.
- `repo-pulse shell-init` prints lines for a shell profile. It never edits
  the profile itself.
- `repo-pulse demo`: the whole dashboard on invented data.

### Coding agents

- Claude Code sessions per repository: working, waiting for you, done,
  with tool calls and duration. Only metadata is read.
- Optional hooks that tell repo-pulse the moment a session starts, waits or
  stops; a status line; and an MCP server with read-only tools.
- Commits that were likely made by an agent are marked as an estimate.

### Other integrations

- **preflight**: findings in uncommitted work, with a secret shown as the
  most urgent thing on the page.
- **Telegram**: an opt-in morning digest, alerts and the weekly review,
  through your own bot. Outbound only: the bot accepts no commands.

### Security

- Binds to `127.0.0.1` only, checks `Host` and `Origin` against an
  allow-list, and sends a strict content security policy.
- The GitHub token and the Telegram credentials are never written to disk,
  to the cache or to a log.
