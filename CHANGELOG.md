# Changelog

What changed in repo-pulse, for the people who use it. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and versions
follow [Semantic Versioning](https://semver.org).

## Unreleased

### Coppicer

- **Watch Coppicer's teams of agents.** Set `coppicer.url` to Coppicer's
  address on this machine, and repo-pulse reads its status API, with `GET`
  only. Off until you set it. See [docs/coppicer.md](docs/coppicer.md).
- **Needs you**: approvals and questions a team waits for, grouped by
  mission, with "Answer in Coppicer"; missions that failed, stalled, are
  ready to review or are held at their budget.
- **Moving**: running missions, with agents done, spend and the time since
  their last progress, and missions paused in Coppicer. **Done**: finished
  missions, in the week's picture and the weekly review, which counts them
  beside your last four weeks and for each project.
- **Agents**: each team as a tree of its agents, with their states, time
  and spend, and the mission's budgets. From Coppicer, from its swarm file
  while it is not running, or from the sessions' marks. The teams that wait
  for you, to answer, to review or to raise a budget, are at the top, as
  Needs you words them.
- **One calm place** for how it stands: a muted line beside the sync time
  when Coppicer cannot be read, and the details on the Settings page.
- **Send a team** opens Coppicer's form for a new mission, filled in. It
  starts nothing.
- The hook copies Coppicer's marks from a session's environment, so a
  team's sessions are grouped under their mission.
- The read token comes from `REPO_PULSE_COPPICER_TOKEN` or the credential
  store, and goes only to the address you set.
- Coppicer was called Conductor while this was built, and its names
  changed with it: `[conductor]` is now `[coppicer]`,
  `REPO_PULSE_CONDUCTOR_TOKEN` is `REPO_PULSE_COPPICER_TOKEN`, the
  credential-store account `conductor-token` is `coppicer-token`,
  `CONDUCTOR_HOME` and `~/.conductor` are `COPPICER_HOME` and
  `~/.coppicer`, and the hook reads the `COPPICER_*` marks instead of
  `CONDUCTOR_*`. The old names are not read, and a `[conductor]` section
  is refused with a line that says so.

### Your projects

- **Gone quiet**: a project where your own work stopped 21 days ago is
  raised once, at the lowest urgency. Set the days with
  `neglect.quiet_days`, or per project with `neglect.projects`. Your
  commits on any branch of a local clone count, by its `user.email`, so a
  branch you push without a pull request keeps a project from going quiet.
- **Set aside**: leave a project alone until a date, with a reason. Its
  needs are put away, except those that must not wait, and its tile is
  dimmed. It can end early when you work on it again: what you start or
  commit yourself, not a collaborator merging your pull request.

### Security

- `git` and `preflight` now run without the GitHub tokens and without
  repo-pulse's own credentials in their environment.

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
