# repo-pulse

**One local page that shows what is going on across every repository you
work on, and what needs you right now.**

It is a dashboard for developers who work with coding agents: your own
repositories, the ones you collaborate on, your organisations' and your
local clones, next to the agent sessions that are working in them. It runs
on your machine, reads GitHub with the token you already have, and never
writes anywhere.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/overview-dark.png">
  <img alt="The overview: a sentence with three counts, a strip of repositories, and three lanes for what needs you, what is moving and what was done this week" src="docs/images/overview-light.png">
</picture>

Every picture on this page is taken from `repo-pulse demo`, which runs on
invented data. They follow your light or dark theme.

## What it answers

- **What needs me?** Review requests, failing checks, conflicts, comments
  nobody answered, work that exists only on this machine, an agent that
  stopped to ask, an approval a team of agents waits for, a secret about to
  be committed, a project you left quiet for weeks. Most urgent first, each
  with its next step as a button.
- **What is moving?** Agents and teams of agents at work, CI runs in
  flight, pull requests waiting on other people.
- **What got done?** This week's merges, reviews, finished missions and
  cleared problems, and twelve weeks of your commits as a river.

The first sentence of the page is those three counts, so the answer is there
before you read anything else.

## A look around

<table>
  <tr>
    <td width="50%" valign="top">
      <b>Repositories</b>, each with a health score<br>
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/images/repositories-dark.png">
        <img alt="The list of repositories with health, open work and local state" src="docs/images/repositories-light.png">
      </picture>
    </td>
    <td width="50%" valign="top">
      <b>One repository</b>: what needs you there, its branches, its CI<br>
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/images/repository-dark.png">
        <img alt="The page of one repository" src="docs/images/repository-light.png">
      </picture>
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <b>Agents</b>: what teams and sessions wait for, and each team as a tree<br>
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/images/agents-dark.png">
        <img alt="What agents and teams wait for, each team of agents as a tree with its budgets, and Claude Code sessions with their state" src="docs/images/agents-light.png">
      </picture>
    </td>
    <td width="50%" valign="top">
      <b>Statistics</b>: every chart answers a question<br>
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/images/statistics-dark.png">
        <img alt="A year of commits as a heatmap, and charts titled as questions" src="docs/images/statistics-light.png">
      </picture>
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <b>Weekly review</b>, compared with your own recent weeks only<br>
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/images/review-dark.png">
        <img alt="One week looked back on" src="docs/images/review-light.png">
      </picture>
    </td>
    <td width="50%" valign="top">
      <b>Go anywhere</b> with <code>Ctrl K</code><br>
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/images/palette-dark.png">
        <img alt="The command palette finding repositories and pull requests" src="docs/images/palette-light.png">
      </picture>
    </td>
  </tr>
</table>

It works on a phone too:

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/overview-phone-dark.png">
  <img alt="The overview at the width of a phone" src="docs/images/overview-phone-light.png" width="300">
</picture>

## Install and quick start

You need **Node 22.13 or newer**, [pnpm](https://pnpm.io), **git**, and the
[GitHub CLI](https://cli.github.com) signed in (`gh auth login`).

```sh
git clone https://github.com/uygarthecodemonster/repo-pulse repo-pulse
cd repo-pulse
pnpm install
pnpm build
```

**Look around first.** The demo runs the whole dashboard on invented data.
It needs no token and asks GitHub for nothing:

```sh
node packages/server/dist/bin/repo-pulse.js demo
```

**Put the commands in your shell.** This prints a few lines for your shell
profile, which give you `repo-pulse` and `rp` in every terminal. repo-pulse
never edits your profile itself: you paste them.

```sh
node packages/server/dist/bin/repo-pulse.js shell-init powershell   # or bash, or zsh
```

**Run it.**

```sh
repo-pulse start     # runs until Ctrl+C, at http://127.0.0.1:4242
repo-pulse install   # or: start it whenever you log in, without admin rights
```

The page is at **http://127.0.0.1:4242**. In Chrome or Edge it can be
installed as an app from the address bar. On Windows, `install` also adds a
Start Menu entry, and `Ctrl+Alt+P` opens the dashboard from anywhere.

| Command                           | What it does                                                 |
| --------------------------------- | ------------------------------------------------------------ |
| `repo-pulse start`                | Run the server and the sync until `Ctrl+C`                   |
| `repo-pulse install`, `uninstall` | Start at login (and stop doing so)                           |
| `repo-pulse status [--json]`      | Is it running, when did it last sync, how much limit is left |
| `repo-pulse open [view]`          | Open the dashboard, for example `repo-pulse open /repos`     |
| `repo-pulse demo`                 | The dashboard with invented data, next to the real one       |
| `repo-pulse shell-init <shell>`   | Print the lines for a shell profile                          |
| `repo-pulse help`                 | Everything else                                              |

### From the terminal: `rp`

`rp` reads the same cache as the page and never asks GitHub, so it answers
at once.

```
rp                 One line: what needs you, unpushed work, failing CI
rp needs           Everything that needs you, most urgent first
rp repos [--all]   Every repository where something is going on
rp repo <name>     One repository
rp unpushed        Work that exists only on this machine
rp ci              Failing CI
rp open [repo]     Open the dashboard, or one repository in it
```

Every form takes `--json`. With the lines from `shell-init`, a new terminal
prints one line when something needs you, and nothing when nothing does.

### From the keyboard

`Ctrl K` goes anywhere. `G` then a letter opens a view (`G O` overview,
`G R` repositories, `G C` agents, `G A` activity, `G S` statistics, `G W`
review). `J` and `K` move through what needs you, `Enter` acts on it, `/`
filters, and `?` shows every shortcut.

## With coding agents

repo-pulse reads Claude Code's session files and shows, per repository,
which sessions are working, which are waiting for you and which are done,
with how long they ran and how many tool calls they made. A session that
stopped to ask you something is at the top of the page, because it does
nothing until you answer.

**Only metadata is read**: times, tool names, token counts, the folder and
the branch. Prompts, answers, file contents and tool input and output are
never stored or shown.

Three optional additions, each one command:

- **Hooks** tell repo-pulse the moment a session starts, waits or stops:
  `repo-pulse claude install-hooks`
- **A status line** for Claude Code: the repository's health, branch, CI and
  how much needs you: `repo-pulse statusline`
- **An MCP server** with ten read-only tools, so an agent can ask "what
  needs me?" itself: `claude mcp add repo-pulse -- repo-pulse mcp`

All of it is in [docs/claude-code.md](docs/claude-code.md).

## With Conductor

Conductor is a separate program that starts and runs teams of agents on
your projects. When you give repo-pulse its address, this page is where
you watch them, and Conductor is where you act:

- **What a team waits for** is at the top of the page: approvals and
  questions, grouped by mission, each with "Answer in Conductor". A mission
  that failed, stalled, is ready to review or is held at its budget is a
  need too.
- **Running missions** are in Moving, with agents done, spend against the
  limit and the time since their last progress. Finished missions are in
  Done, and the weekly review counts them beside your last four weeks.
- **Each team is a tree** in the Agents view: the lead, its specialists and
  their workers, each with its state, its time and, when Conductor gives
  it, its spend, and the team's budgets.
- **Send a team** opens Conductor's form for a new mission, filled in for a
  project that went quiet or a mission that stalled. It starts nothing.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/team-dark.png">
  <img alt="One team of agents: its budgets for spend, time, tokens, agents, live agents and depth, above a tree of its lead, two specialists and their workers, each with its state, its time and a link into Conductor" src="docs/images/team-light.png">
</picture>

repo-pulse only reads Conductor's status API, with `GET` and a read token
from the environment or the credential store, and only at the address you
set on this machine. It shows ids, names, states, numbers and times, never
a prompt, a question, a report or other output of an agent. When Conductor
is not running, the page says so in one place and keeps the last known
teams. Everything is in [docs/conductor.md](docs/conductor.md).

A project of yours where you have done nothing for three weeks is raised
gently, whether or not you use Conductor. When that is on purpose, set it
aside with a reason and a date: it stops asking, and its tile is dimmed
until then.

## With git-preflight

[git-preflight](https://github.com/uygarthecodemonster/git-preflight) is a separate tool, by the same author, that checks changes
before they are committed: secrets, large files, merge markers and the like.
The two work together, and neither depends on the other.

When `preflight` is installed, repo-pulse runs `preflight check --all
--format json` in each clone that has uncommitted changes, and shows what it
finds:

- **A secret in uncommitted work is the most urgent thing on the page.** It
  is listed before review requests and failing CI, and it takes the most off
  a repository's health, because once it is committed and pushed it cannot
  be taken back.
- Its button opens the file at the line in your editor. The second one
  copies the `preflight` command to run it yourself.
- Other findings are listed on the repository's page.
- The MCP tool `preflight_findings` gives an agent the same list, so it can
  fix a finding before it commits.

repo-pulse stores where a finding is and what rule found it. It never stores
the matched text: a secret stays in the file it was found in.

Without `preflight` nothing changes: the page says it was not found, and
everything else works. Set `preflight.path` if it is not on your `PATH`.

## Away from the computer: Telegram

Off by default. When you turn it on, a bot that is yours sends you a digest
in the morning, an alert when something cannot wait, and the weekly review.
It only ever sends: the bot accepts no commands, so there is nothing to
control remotely. A private repository is counted in a message but not
named. Setting it up takes five minutes:
[docs/telegram.md](docs/telegram.md).

## Security, in short

The full threat model is in [SECURITY.md](SECURITY.md). The short version:

- **Localhost only.** The server binds to `127.0.0.1` and nothing else. It
  checks the `Host` and `Origin` of every request against an allow-list, so
  a web page you visit cannot talk to it, also not through DNS rebinding.
- **The token never touches the disk.** It is asked from `gh auth token`
  when needed and kept in memory. It is never written to the cache, a log,
  an error message or the page, and you are never asked to paste it.
- **Read-only.** repo-pulse never writes to GitHub: the client refuses
  anything that is not a `GET` or a GraphQL query. It never changes a
  repository on disk: it runs `git` from a short list of commands that only
  read. It sends Conductor nothing but a `GET`.
- **Nothing leaves your machine**, except the requests to `api.github.com`
  and, if you turn it on, the messages to your own Telegram bot. There is
  no telemetry and no account.
- **Strict headers.** A content security policy that allows this server
  only: no inline script, no other host.

**Token scopes.** With `gh auth login` the token has the scopes `gh` asks
for; repo-pulse uses `repo` (to read private repositories) and `read:org`
(to see your organisations' repositories). Those classic scopes cannot be
read-only, which is why reading only is enforced in repo-pulse's own code.
If you want GitHub to enforce it too, see
[SECURITY.md](SECURITY.md#the-github-token).

## Configuration

Everything works without a configuration file. To change something, create
`config.toml`:

| System       | Where                                   |
| ------------ | --------------------------------------- |
| Windows      | `%APPDATA%\repo-pulse\config.toml`      |
| macOS, Linux | `~/.config/repo-pulse/config.toml`      |
| Anywhere     | the file that `REPO_PULSE_CONFIG` names |

A setting that repo-pulse does not know is an error, so a typing mistake is
never silently ignored. The Settings page shows what is in effect.

```toml
port = 4242

[scan]
roots = ["~/projects", "~/work"]
max_depth = 4

[github]
include = ["some-org", "someone/a-repository"]
hide = ["someone/an-old-fork"]

[notifications]
desktop = true
```

| Setting                         | Default                | What it does                                                             |
| ------------------------------- | ---------------------- | ------------------------------------------------------------------------ |
| `port`                          | `4242`                 | The port on `127.0.0.1`                                                  |
| `scan.roots`                    | common folders (below) | Where to look for local clones                                           |
| `scan.max_depth`                | `4`                    | How deep to look under each root, 1 to 8                                 |
| `github.include`                | `[]`                   | More owners (`"owner"`) or repositories (`"owner/name"`) to follow       |
| `github.hide`                   | `[]`                   | Repositories to leave out                                                |
| `github.show_archived`          | `false`                | Show archived repositories                                               |
| `sync.local_seconds`            | `30`                   | How often local clones are read (at least 5)                             |
| `sync.needs_seconds`            | `60`                   | How often open work and CI are fetched (at least 30)                     |
| `sync.activity_seconds`         | `300`                  | How often the repository list and the activity are fetched (at least 60) |
| `sync.stats_seconds`            | `3600`                 | How often the statistics are fetched (at least 300)                      |
| `notifications.desktop`         | `false`                | Desktop notifications while the page is open                             |
| `notifications.review_requests` | `true`                 | ...for a new review request                                              |
| `notifications.failing_ci`      | `true`                 | ...for newly failing CI                                                  |
| `notifications.comments`        | `true`                 | ...for a new comment that waits for you                                  |
| `claude.enabled`                | `true`                 | Read Claude Code's sessions                                              |
| `claude.dir`                    | `~/.claude`            | Where Claude Code keeps them                                             |
| `claude.titles`                 | `false`                | Show a session's short title. The only non-metadata that can be shown    |
| `preflight.enabled`             | `true`                 | Run `preflight` on clones with uncommitted changes                       |
| `preflight.path`                | `""` (look on `PATH`)  | The `preflight` program                                                  |
| `telegram.enabled`              | `false`                | Send to Telegram at all                                                  |
| `telegram.digest`               | `true`                 | The morning digest                                                       |
| `telegram.digest_time`          | `"08:00"`              | When, on your own clock                                                  |
| `telegram.alert_secrets`        | `false`                | An alert for a secret in uncommitted work                                |
| `telegram.alert_failing_ci`     | `false`                | An alert for newly failing CI                                            |
| `telegram.alert_agents`         | `false`                | An alert for an agent, or Conductor, that waits for you                  |
| `telegram.weekly_review`        | `false`                | The weekly review, on Sunday                                             |
| `telegram.weekly_time`          | `"18:00"`              | When                                                                     |
| `telegram.name_private`         | `false`                | Name private repositories in messages                                    |
| `coppicer.url`                  | `""` (off)             | Conductor's address on this machine, such as `"http://127.0.0.1:3000"`   |
| `coppicer.home`                 | `~/.coppicer`          | Conductor's folder. It is never scanned for clones                       |
| `neglect.quiet_days`            | `21`                   | After how many quiet days a project you work on is raised, 0 for never   |
| `neglect.projects`              | `[]`                   | Days for one project: `"owner/name=14"`, `"local:<folder>=0"`            |

The default `scan.roots` are `~/projects`, `~/code`, `~/src`, `~/dev`,
`~/repos` and `~/source/repos`; the ones that do not exist are skipped.

`coppicer.url` has to be an address on this machine (`127.0.0.1`,
`localhost` or `[::1]`) with its port and nothing after it. Until it is set,
Conductor is not read. `coppicer.home` must not hold a scan root, since
nothing in it is scanned: the configuration is refused if it does. A
`local:` folder in `neglect.projects` is a full path or starts with `~`,
like the other folders, and each project is listed once. A project named
there is watched however long it has been quiet, but only while the cache
still holds your last work there: your commits and agent sessions are kept
for about a year (372 days), though an open pull request of yours, a
Conductor mission or a commit on no remote yet can date it for longer. See
[Gone quiet, and set aside](docs/conductor.md#gone-quiet-and-set-aside).

There is no setting for a token, on purpose. A configuration file that holds
one is refused. A `[conductor]` section, as `[coppicer]` was called before,
is refused too, with a line that says so.

| Environment variable                                    | What it does                                                  |
| ------------------------------------------------------- | ------------------------------------------------------------- |
| `GITHUB_TOKEN`                                          | Used when `gh auth token` gives no token                      |
| `REPO_PULSE_COPPICER_TOKEN`                             | Conductor's read token, instead of the credential store       |
| `REPO_PULSE_CONFIG`                                     | The configuration file to read                                |
| `REPO_PULSE_DATA_DIR`                                   | Where the cache is kept                                       |
| `REPO_PULSE_PORT`                                       | The port, over the one in the file                            |
| `CLAUDE_CONFIG_DIR`                                     | Where Claude Code keeps its files, unless `claude.dir` is set |
| `COPPICER_HOME`                                         | Conductor's folder, unless `coppicer.home` is set             |
| `REPO_PULSE_TELEGRAM_TOKEN`, `REPO_PULSE_TELEGRAM_CHAT` | The Telegram bot and chat, instead of the credential store    |

The cache is one SQLite file: `%LOCALAPPDATA%\repo-pulse\repo-pulse.db` on
Windows, `~/.local/share/repo-pulse/repo-pulse.db` elsewhere. Deleting it
loses nothing that GitHub, Conductor and your clones do not have, except
what you snoozed, dismissed or set aside, and the history that is kept only
here (when problems were cleared, agent sessions older than Claude Code
keeps them, and missions older than Conductor lists them).

## Questions

### Why local-first?

Because of what it reads. To answer "what needs me?" it has to see your
private repositories, the state of the clones on your disk and what your
agents are doing. A hosted service would need a token that can read all of
that, kept on somebody else's server, and it could not see your disk at all.
Here the token stays in memory on your own machine, the cache is a file you
can delete, and there is no account, no server to trust and nothing to pay.

It is also why it is fast: the page paints from the local cache in well
under a second, and the sync runs behind it.

### Why read-only?

So that running it can never make anything worse. A dashboard that is open
all day, started at login, with a token that reaches every repository you
have, should not be able to merge, close, push or delete, by a bug or
through somebody who found a way in. So it cannot: there is no code path
that writes to GitHub or to a repository.

It also keeps the page honest. Every problem leads to an action, but the
action is yours: a link to the right place on GitHub, your editor opened at
the line, or a command copied for you to run.

### Does it send my data anywhere?

No. It talks to `api.github.com` with your token, and to Telegram if you
turn that on. Nothing else: no telemetry, no update check, no fonts or
scripts from another host.

### How much of GitHub's rate limit does it use?

Little. It asks GraphQL for many repositories at once, sends an `ETag` with
REST requests so that an unchanged answer costs nothing, and only polls CI
and events for repositories with recent activity. It always leaves a
reserve, stops before the limit and says so on the page.
`repo-pulse status` shows what is left.

### Does it work without GitHub, or offline?

Yes. Local clones, agents and preflight findings need no network. The rest
of the page shows what was last fetched, with how old it is.

### Which coding agents does it know?

Claude Code today, alone or in teams that Conductor runs. The page's
vocabulary for agents (working, waiting, done, failed) is not tied to one
product.

### Why is there no streak counter?

On purpose. Progress is shown as history: a year of days, the weeks that
had a commit, this week next to your own recent weeks. Nothing counts down
and nothing breaks when you take a week off.

## How it is built

A small local server (Node, [Hono](https://hono.dev), SQLite) that syncs
into a cache and serves a React page, with server-sent events for live
updates. [DESIGN.md](DESIGN.md) explains the architecture, the sync and
its rate-limit budget, the caching model, the health score and the
trade-offs. The look of the page follows
[docs/design/DIRECTION.md](docs/design/DIRECTION.md).

To work on it, see [CONTRIBUTING.md](CONTRIBUTING.md). What changed is in
[CHANGELOG.md](CHANGELOG.md).

## Licence

[MIT](LICENSE)
