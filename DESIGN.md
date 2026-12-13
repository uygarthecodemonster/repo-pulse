# Design

How repo-pulse is built and why. It is written so that somebody who reads
it once can explain the system to somebody else: what the parts are, how
data moves, what was traded for what.

For how the page looks and behaves, see
[docs/design/DIRECTION.md](docs/design/DIRECTION.md). For the threat model,
see [SECURITY.md](SECURITY.md).

## In one paragraph

repo-pulse is one Node process on your machine. A scheduler reads three
kinds of sources (GitHub's API, your local clones through `git`, and the
session files of coding agents), and Conductor's status API when you turn
it on, and writes what it finds into one SQLite file. An HTTP server on
`127.0.0.1` answers the page's questions from that file only, so the page
paints at once whatever the network is doing. When the cache changes, the
server says so over server-sent events and the page asks again. Nothing
is ever written back to a source.

## Architecture

```mermaid
flowchart LR
  subgraph sources [Sources, only ever read]
    GH[GitHub API<br/>GraphQL and REST]
    GIT[Local clones<br/>git as a subprocess]
    CC[Claude Code<br/>session files and hooks]
    PF[preflight<br/>as a subprocess]
    CD[Conductor<br/>status API and swarm files]
  end

  subgraph process [repo-pulse, one Node process on 127.0.0.1]
    SCHED[Scheduler<br/>one task at a time]
    DB[(SQLite cache<br/>one file)]
    API[HTTP API<br/>Hono]
    BUS[Event bus]
    SSE[SSE stream<br/>topic names only]
  end

  subgraph clients [Clients]
    WEB[The page<br/>React, TanStack Query]
    RP[rp, status line,<br/>MCP server]
    TG[Telegram<br/>outbound only]
  end

  GH --> SCHED
  GIT --> SCHED
  CC --> SCHED
  PF --> SCHED
  CD --> SCHED
  SCHED -->|writes| DB
  SCHED -->|what changed| BUS
  BUS --> SSE
  DB -->|reads| API
  API --> WEB
  SSE -->|"changed: needs, ci, ..."| WEB
  DB -->|read-only handle| RP
  SCHED --> TG
```

The repository is a pnpm workspace with three packages:

| Package           | What it is                                                                                           |
| ----------------- | ---------------------------------------------------------------------------------------------------- |
| `packages/shared` | The types of everything that crosses the API, and a few small functions both sides need              |
| `packages/server` | The process above: sync, cache, API, the command line (`repo-pulse`, `rp`), the hook, the MCP server |
| `packages/web`    | The page: React, Vite, Tailwind, TanStack Query. Built to static files that the server serves        |

Inside the server, the folders follow the diagram: `github/`, `git/`,
`claude/`, `preflight/` and `conductor/` each read one source; `sync/`
schedules them; `db/` is the cache; `data/` turns cached rows into what a
page shows (needs, health, statistics, the weekly review) with no I/O of
its own; `http/` serves it; `security/` holds the checks every request
passes.

Two rules shape the code more than any other:

- **Reading a source and answering the page never happen in the same
  call.** A request from the page only ever reads the cache.
- **Everything in `data/` is a pure function** of cached rows, the time and
  the time zone. That is why 1,200 unit tests need neither a network nor a
  clock, and why `rp` and the MCP server give the same answers as the page.

## The life of one piece of data

A colleague asks for your review:

1. Within a minute the `needs` task runs its GraphQL searches. The pull
   request is in the answer and is written to `work_items`.
2. The task reports that the topic `work` changed. The bus passes that to
   every open SSE stream as `changed: ["work", "needs"]`. No data: only
   the names of topics.
3. The page's live connection invalidates its queries. TanStack Query asks
   `/api/v1/overview` again.
4. The server reads the cache, runs the pure functions that decide what
   needs you and how urgently, and answers. The item appears at the top of
   the lane with the button "Review changes".
5. If desktop notifications are on, the page shows one. If Telegram alerts
   are on, the scheduler's Telegram task sends one line.

Nothing in steps 3 and 4 touches GitHub, so they take a few milliseconds.

## Sync

### Tasks

The scheduler runs a list of tasks, each with its own interval. It ticks
once a second, runs what is due **one at a time**, and never starts a task
while another one runs.

| Task           | Default interval | Reads                                                                     | Setting                 |
| -------------- | ---------------- | ------------------------------------------------------------------------- | ----------------------- |
| `local`        | 30 s             | Local clones: status, branches, stashes                                   | `sync.local_seconds`    |
| `agents`       | 15 s             | Claude Code's session files, from where each was last read                | fixed                   |
| `preflight`    | 60 s             | `preflight` in clones whose uncommitted changes are new, at most 3 a pass | fixed                   |
| `conductor`    | 15 s             | Conductor's status, missions, what waits and up to 4 teams (when set)     | fixed                   |
| `repositories` | 5 min            | The list of your repositories                                             | `sync.activity_seconds` |
| `needs`        | 60 s             | Open pull requests and issues that involve you; CI runs                   | `sync.needs_seconds`    |
| `activity`     | 5 min            | Work that ended in the last 8 days; repository events                     | `sync.activity_seconds` |
| `statistics`   | 1 h              | Work that ended in 90 days; a year of your commits; cleans up the cache   | `sync.stats_seconds`    |
| `telegram`     | 60 s             | Nothing: decides whether a message is due (only when turned on)           | fixed                   |

The intervals follow how fast each answer goes stale and what it costs.
Uncommitted work changes by the minute and reading it is free, so it is
read often. A year of commits changes slowly and costs the most, so it is
read hourly.

Two things run a task before its time, so the page does not wait for a
timer:

- **A file watcher** on each clone's `.git` folder runs `local` when a
  commit, a checkout or a fetch happens (settled for 400 ms, at most once
  in 5 s).
- **A hook** in Claude Code runs `agents` the moment a session starts,
  waits or stops.

"Sync now" on the page makes every task due.

### When something fails

| What happened              | What the scheduler does                                                        | What the page says             |
| -------------------------- | ------------------------------------------------------------------------------ | ------------------------------ |
| No token                   | Tries the GitHub tasks again in 60 s. Local tasks go on                        | Signed out, and how to sign in |
| Rate limit reached         | Stops the GitHub tasks until the limit resets. "Sync now" does not override it | Limited, and until when        |
| No network                 | Backs off: 30 s, 1 min, 2 min, up to 10 min                                    | Offline, and the last sync     |
| One task fails another way | Delays that task only                                                          | Which part is stale            |
| Conductor cannot be read   | Tries again in 15 s and keeps what it read. Never counts as a failed sync      | One muted line, and Settings   |

Local clones and agents never depend on GitHub, so the page stays useful
offline.

### The rate-limit budget

GitHub allows 5,000 GraphQL points and 5,000 REST requests an hour.
repo-pulse is built to stay far under both, for three reasons that add up.

**GraphQL for the bulk.** One query returns 50 repositories or 50 pull
requests with their reviews, checks and labels. The same over REST would be
hundreds of requests.

**Conditional requests for REST.** CI runs and repository events have no
good GraphQL form, so they use REST, one request per repository. Each is
sent with the `ETag` of the last answer. When nothing changed GitHub
answers `304 Not Modified`, which does not count against the limit. The
`ETag` is remembered only after the data was stored, so a crash between the
two can lose time, never data.

**Only where something happens.** CI runs and events are polled for
repositories with activity in the last 30 days, at most 40 of them.

What that comes to:

| Task           | Requests per run                                        | Runs an hour | An hour, at most                    |
| -------------- | ------------------------------------------------------- | ------------ | ----------------------------------- |
| `repositories` | 1 GraphQL per 50 repositories, per owner                | 12           | about 50 points                     |
| `needs`        | 6 GraphQL searches, and lookups in batches of 50        | 60           | about 550 points                    |
| `needs`        | 1 REST per active repository (CI runs)                  | 60           | 2,400 requests if every one changed |
| `activity`     | 5 GraphQL searches                                      | 12           | about 100 points                    |
| `activity`     | 1 REST per active repository (events)                   | 12           | 480 requests if every one changed   |
| `statistics`   | Searches, and 1 GraphQL per repository with new commits | 1            | about 100 points                    |

So an hour costs about 800 of the 5,000 GraphQL points, a sixth of the
budget, whatever happens in the repositories. REST could cost 2,880 of
5,000 requests if all 40 active repositories had a new CI run every minute
of the hour; in practice almost every REST answer is a free `304`.

Measured on the account this was developed on (27 repositories, 13 of them with
activity in the last 30 days): a first full sync cost 22 points and 26 requests, and the first
pass over a year of commits 80 points more. After that each `needs` pass
cost 9 points, the whole came to about 15 points a minute, and in twelve
minutes not one REST request was counted.

The budget is tracked, not assumed:

- Every answer carries GitHub's own count of what is left, per resource.
  The client keeps it in memory and the page and `repo-pulse status` show
  it.
- **A reserve of 100** is never spent. When less is left, requests wait for
  the reset.
- A `429`, or a `403` that says to wait, pauses for as long as GitHub says.
- The lowest interval a setting accepts is bounded (5 s local, 30 s needs,
  60 s activity, 5 min statistics), so a typing mistake in the
  configuration cannot hammer the API.

## The cache

One SQLite file, opened through Node's built-in `node:sqlite`, in WAL mode
so that `rp` and the MCP server can read while the server writes.

| Table                 | Holds                                                                       |
| --------------------- | --------------------------------------------------------------------------- |
| `repos`               | Your repositories: names, visibility, language, stars, counts               |
| `work_items`          | Pull requests and issues that involve you, each as one JSON document        |
| `ci_runs`             | The last 100 workflow runs of each active repository                        |
| `commits`             | Your commits on default branches: when, where, lines. No messages           |
| `events`              | The activity feed, 30 days                                                  |
| `clones`              | Your local clones: branch, counts of changed and unpushed. No file names    |
| `agent_sessions`      | Per session file: the metadata tally, and how far it was read               |
| `agent_live`          | The last event a hook sent per session                                      |
| `preflight_checks`    | Per clone: when it was checked, against which state, the findings           |
| `conductor_missions`  | Conductor's missions as last read, and whether it still lists them          |
| `conductor_trees`     | The last known team of each mission, from Conductor or its swarm file       |
| `conductor_attention` | What waits for the operator in Conductor, as last read                      |
| `agent_marks`         | Which team a session works for, from the hook or from its folder            |
| `project_pauses`      | Projects you set aside: the reason, the last day, whether work ends it      |
| `need_log`            | When each need was first seen and when it cleared                           |
| `item_state`          | What you snoozed or dismissed                                               |
| `sync_state`          | Small values the sync remembers: ETags, cursors, who you are, what was sent |

**The model.** The cache is a copy that can be rebuilt, plus a little that
cannot.

- Everything from GitHub and from disk is a **copy**. Deleting the file
  loses nothing; the next sync fetches it again.
- A few things are **only here**: what you snoozed or dismissed
  (`item_state`) or set aside (`project_pauses`), when a problem appeared
  and went away (`need_log`, which is how "cleared this week" is known),
  agent sessions older than Claude Code keeps its own files, and missions
  older than Conductor lists.
- Rows are stored close to how they were fetched, and **everything the
  page shows is computed when asked**: needs, health, statistics, the
  review. A threshold or a formula can change without migrating anything,
  and there is no derived state to get out of step.
- Old rows are removed by the hourly task: closed work after 90 days, feed
  after 30, commits, sessions and their marks after 372 (53 weeks and a
  day, so the year's heatmap is whole), and breaks whose last day has
  passed. Conductor's task removes its own once a day, so that it works
  signed out too: missions 400 days after they ended, missions Conductor no
  longer lists 30 days after they were last read, and any past 5,000.
- Migrations are numbered, each runs in one transaction, and the number is
  SQLite's `user_version`. A read-only client that finds a newer or older
  schema says so and stops, it never guesses.

**First paint.** When the server starts it opens the cache and listens
before it syncs anything. The page gets yesterday's data in milliseconds
with how old it is, and fresh data replaces it as tasks finish. Two tests
hold this: every answer the pages are built from stays under a second on a
cache several times a busy year (400 repositories, 7,500 pull requests and
issues, 40,000 commits), and in a real browser every view has painted
within a second. On a laptop the slowest answer takes about 160 ms.

## Live updates: why SSE and not WebSockets

The page needs to hear one thing from the server: "something changed, ask
again". That is one direction, a few small messages a minute.

- **Server-sent events are exactly that**: an HTTP response that stays
  open. No upgrade, no second protocol, no library on either side. The
  browser's `EventSource` reconnects by itself.
- **WebSockets would add what is not needed**: a channel from the page to
  the server, which here would be a second way to send commands, with its
  own origin check to get right. The page already has a way to ask for
  things (`fetch`), and it passes the same checks as everything else.
- **The stream carries no data, only topic names** (`needs`, `ci`,
  `agents`, ...). The page then fetches through the ordinary API. So there
  is one place where data is shaped and checked, one cache on the page
  (TanStack Query), and a missed event costs nothing: the page also asks
  again every minute and whenever the connection comes back.
- A comment line every 25 s keeps the connection alive through anything in
  between.

The cost: SSE over HTTP/1.1 uses one of the browser's six connections per
tab. With many tabs of repo-pulse open, the seventh would wait. For a
dashboard that lives in one tab or one installed window, that is fine.

## What needs you

Every need has a kind, an urgency and one primary action. The rules are in
one file (`data/needs.ts`) with their thresholds named.

| Kind                                     | Urgency                                   | The action                                 |
| ---------------------------------------- | ----------------------------------------- | ------------------------------------------ |
| Secret in changes                        | now                                       | Open in editor, at the line                |
| Agent waiting                            | now                                       | Open in editor, or copy the resume command |
| Conductor waiting (approvals, questions) | now                                       | Answer in Conductor                        |
| Review requested                         | soon; now after 3 days                    | Review changes                             |
| Checks failing on your pull request      | soon                                      | Open the failing run                       |
| Conflict                                 | soon                                      | Open conflicts                             |
| Changes requested                        | soon                                      | Open the review                            |
| Unanswered comment                       | soon on a pull request, later on an issue | Open the comment                           |
| Mission failed                           | soon                                      | Open result                                |
| Mission stalled                          | soon                                      | Open mission; Send a team under more       |
| Mission ready to review                  | soon                                      | Review result                              |
| Mission held at its budget               | soon                                      | Open mission                               |
| CI failing on a default branch you own   | soon                                      | Open the failing run                       |
| Unpushed work                            | later after 1 day; soon after 3           | Copy the push command                      |
| Uncommitted work                         | later after 3 days; soon after 7          | Open in editor                             |
| Stale pull request                       | later, after 14 days                      | Open the pull request                      |
| Project gone quiet                       | later, after 21 days by default           | Send a team, else open in editor or GitHub |

The order within an urgency is fixed: what can do damage first (a secret),
then an agent or a team that does nothing until you answer, then people who
wait for you, then Conductor's missions, then your own work that is stuck,
and last a project that is only left. A snoozed or dismissed need comes
back when it changes: a new push, a new comment, a new failure.

An action is always a link, an editor opened, or a command copied.
repo-pulse never acts for you, which is what read-only means on the page.

**Conductor's needs** come from its attention list and nothing else, while
what it said is live (see [Conductor](#conductor)); a stalled mission is the
one exception, since the contract has no attention item for it. A mission
raises one need at most, and a mission that needs you is not also moving.

**A project gone quiet** is raised from your own last work there (see
[Your own last work](#your-own-last-work)), once per quiet spell, and never
alerts on Telegram. **A project set aside** puts its needs away until its
last day, except a secret, an agent waiting, Conductor waiting and a
mission held at its budget, which must not wait. Those needs are not
counted as hidden and not logged as cleared: the need log keeps every need,
so a break never reads as work done. The page's lists and
`GET /api/v1/needs` leave the put-away needs out; `GET /api/v1/needs/<id>`
still finds them.

## The health score

One number per repository, so that a list of forty can be read at a
glance. It starts at 100 and each problem takes points off. It never goes
below 0.

| Signal                                               | Points                                   |
| ---------------------------------------------------- | ---------------------------------------- |
| A secret in uncommitted work                         | −40                                      |
| CI failing on the default branch                     | −30                                      |
| A pull request of yours with conflicts               | −10 each, at most −20                    |
| A pull request of yours with failing checks          | −10 each, at most −20                    |
| A pull request of yours with no activity for 14 days | −5 each, at most −15                     |
| Uncommitted work for 3 days                          | −10; −20 after 14 days                   |
| Unpushed work for 1 day                              | −10; −20 after 7 days                    |
| No push for 90 days                                  | −5; −10 after 180 days; −15 after a year |

**80 and up is good, 50 and up is fair, below that is poor.**

Why it looks like this:

- **It subtracts, and says what it subtracted.** Next to every score the
  page lists the reasons, so the number is never the only thing to go on,
  and each reason is something you can fix.
- **A secret outweighs everything**, because it is the one problem that
  cannot be undone once pushed. A red default branch is the largest
  ordinary problem. Being quiet costs the least: a finished project is not
  an unhealthy one.
- **Caps stop one kind from deciding everything.** Ten stale pull requests
  are not ten times as bad as one.
- **Only your own, non-draft pull requests count.** Somebody else's stale
  pull request says nothing about how you keep the repository.
- **The weights are a judgement**, written in one constant
  (`HEALTH_RULES`) so they can be read, argued with and changed.
- **A project set aside is not scored for being quiet**, and its reasons
  do not say it was set aside: quiet is what you chose, and every reader of
  health, agents among them, would otherwise learn of the break.

A score of the same shape was considered for people ("how are you doing")
and rejected: see principle P5 in the design direction. The page shows
progress as history and never grades the person.

## Your own last work

Whether a project went quiet, and whether a break ends early, both ask
when **you** last worked there. One pure function (`data/last-activity.ts`)
answers it, from your own work only:

- your commits on default branches;
- the latest commit a clone's own git identity (`user.email`) wrote and
  committed on any of its branches or remote-tracking branches, dated by
  when it was written, so a branch you push for weeks without a pull
  request counts, but not someone else's merge of it, once fetched;
  Conductor's team branches (`conductor/…`) are left out until they are
  merged into one of yours, even when checked out, since their agents
  commit as you;
- the checked-out commit of a clone, but only of a clone with no remote or
  when that commit is not on the remote yet, since a pull moves it
  otherwise (so a clone of a GitLab or Bitbucket repository with no
  `user.email` counts only through its sessions);
- your agent sessions, placed in a project by their Conductor marks first,
  then by their folder;
- Conductor's missions there;
- your own pull requests, by when they last changed.

**Never `pushedAt`.** Bots and collaborators push too, and a project you
left would look busy for every update a bot made.

Two choices are deliberate. A pull request of yours is dated by when it
last changed, and a reviewer's comment changes it, so a comment starts a
new quiet spell: a pull request that others work on is not a project you
left. And for a break that ends "when I work on it again", only your own
acts after the break began count: a mission by when it was started (its
team's sessions are left out), a pull request by when it was opened, and a
commit only when you committed it yourself. GitHub finds your commits by
author, so when someone else squash or rebase merges your pull request,
the commit is yours by author and dated when it was merged; the commits
table keeps whether GitHub's committer was you (`committed_by_user`). A
clone's own commits already ask for its identity as committer too, so a
fetched merge does not count there either. A merge or edit made through
GitHub (its website, `gh`, the API or auto-merge) is committed by GitHub
itself, so it does not end a break even when you made it. A team at work,
a reviewer, or a collaborator merging your work never ends your break.

The three older times of last activity (the Repos table, health and the
fleet) say how busy a repository is, whoever made it so, and are unchanged.
`loadNeeds` works out your own last work only when a quiet threshold is on
somewhere.

## Local clones

Clones are found by walking the configured folders to a bounded depth,
skipping hidden folders, links and `node_modules`. Each one is read by
running `git`, four at a time:

```
git status --porcelain=v2 --branch -z
git for-each-ref refs/heads        (branch, upstream, ahead and behind)
git stash list
git config --get-regexp ^remote\..*\.url$
git config --get user.email
git log -1 --format=%cI
git log --fixed-strings --regexp-ignore-case --author=<address> --since=<372 days ago>
        --format=%at --exclude=conductor/* --branches --exclude=*/conductor/* --remotes
        [HEAD, when detached] --
```

The last one finds your own latest commit on any branch, for when you last
worked on a project (see above). The address is matched as fixed text,
whole, and is never stored: only the date is. Git limits and orders by
commit date, and a rebase keeps the author date, so every match is listed
and the latest author date within the window is taken. When this command
fails or is too slow, the date from the last scan is kept and the rest of
the clone is read as usual.

- **Why a subprocess and not a library.** `git` is the only implementation
  that is right about every repository on every platform: worktrees,
  submodules, sparse checkouts, whatever comes next. It is already
  installed, and it is the same program the user trusts with these
  repositories.
- **Read-only by construction.** Commands come from an allow-list; each
  runs with `--no-optional-locks` and the file system monitor off, so not
  even the index is refreshed. See SECURITY.md.
- **Cross-platform on purpose.** Output is read with `-z` (no quoting, no
  line endings to guess), lines are split on `\r?\n`, paths go through
  Node's `path`, and a drive letter is never mistaken for a remote of the
  form `host:path`.

## Coding agents

Claude Code writes each session to a JSON-lines file. repo-pulse reads
those files incrementally (from where it stopped, whole lines only) and
keeps a **tally** per session: start and end, folder, branch, how many
turns, which tools how often, tokens, and the spans in which it was active.
From the tallies and the last hook event it decides a state:

| State   | Means                                                                |
| ------- | -------------------------------------------------------------------- |
| working | Something was written in the last 3 minutes                          |
| waiting | A hook said it stopped to ask, less than 12 hours ago                |
| done    | It ended its turn and nothing followed                               |
| failed  | Its last entry was an error                                          |
| unknown | It went quiet in the middle of its work, and the file cannot say why |

- **The file format is not a public contract**, so the reader is
  defensive: it takes what it recognises, counts what it does not, and
  shows "format not recognised" instead of guessing.
- **Without hooks, "waiting" cannot be known**, because a session that
  waits writes nothing. The hooks are optional and add it. A hook is a
  small program that posts one event to `127.0.0.1` and exits within a
  second whatever happens.
- **"Likely made by an agent"** is an estimate: a commit whose time is
  within two minutes of a `git commit` tool call in a session in that
  folder.
- The words for states are fixed across the product (principle P11), so
  that another agent, or Conductor's teams, use the same lanes.

The MCP server (`repo-pulse mcp`) and `rp` open the cache read-only and
call the same pure functions as the API. They never sync and never hold a
token. The few settings they need (Conductor's address and the quiet
thresholds) the server leaves in the cache when it starts, as `config.view`
in `sync_state`, which holds no secret.

## Conductor

Conductor runs teams of agents. repo-pulse reads it as one more source,
by the integration contract (version 1) that the two agree on. The rule
that shapes the code: **repo-pulse watches, Conductor acts.** How to turn it
on and what the user sees is in [docs/conductor.md](docs/conductor.md).

- **One client, one address.** `conductor/client.ts` sends only `GET`
  requests, only to `conductor.url` plus the fixed path `/api/status/v1`.
  It follows no redirect, gives up after 3 s and 1 MiB, sends the last
  `ETag` back, and asks for each address no more often than the contract
  allows (5 s for `meta` and `attention`, 15 s for the rest). A failure is
  kept as its kind only, never as a message: Node's messages can quote a
  header or a body.
- **The task never throws.** A round reads `meta`, `attention` (replaced as
  a whole), `missions` (kept; a mission that was open and is no longer in a
  whole list is marked gone) and the trees of up to 4 open missions. How it
  went is the status in `sync_state`, which the header and Settings read.
  While Conductor is not connected, the teams come from the swarm files in
  its home folder, at most 12 a round.
- **Each item on its own.** The envelope of an answer must be right; each
  item in it is checked alone, and one that is not right is skipped and
  counted, never logged. What a newer Conductor adds (a field, a state, a
  kind) is kept as "unknown" or "other" rather than refused. Every text goes
  through one cleaning function, and every link is resolved against the
  configured address and rebuilt on it.
- **Live, or last known.** What Conductor said counts as how things are
  only while it is connected and was read in the last 2 minutes
  (`isLive`). Only then does it raise a need or move anything. Otherwise
  the Agents view shows the last known teams with their age, and Done keeps
  finished missions.
- **Teams in the Agents view.** The hook copies Conductor's marks from a
  session's environment onto each event, and the folder of a session in one
  of Conductor's worktrees says its mission too. Both are stored as
  `agent_marks` when an event or a transcript comes in, so no reader needs
  to know Conductor's home. A tree is built from Conductor's answer, else
  the swarm file, else the marks, and is drawn safely whatever it says (a
  loop or a missing parent puts an agent at the top). While Conductor is
  live, a team's sessions belong to it and raise nothing of their own: the
  attention list is the only "your turn".
- **Send a team** is the one address repo-pulse builds: Conductor's form
  for a new mission, filled in with fixed words. It starts nothing.

## preflight

repo-pulse and git-preflight are separate programs with one contract
between them: the JSON that `preflight check --all --format json` prints.

```json
{
  "schema_version": 1,
  "tool": { "name": "git-preflight", "version": "0.3.0" },
  "source": { "mode": "all", "base": null },
  "summary": {
    "files_checked": 12,
    "findings": 1,
    "errors": 1,
    "warnings": 0,
    "infos": 0,
    "blocking": true
  },
  "findings": [
    {
      "rule_id": "PF001",
      "rule_name": "secret-assignment",
      "severity": "error",
      "path": "config/settings.yml",
      "line": 12,
      "message": "Hardcoded credential assigned to 'password'",
      "snippet": "...",
      "fix": "Move it to the environment"
    }
  ]
}
```

- repo-pulse reads `schema_version`, `tool.version` and, of each finding,
  `rule_id`, `rule_name`, `severity`, `path`, `line`, `message` and `fix`.
  **`snippet` is never read into the cache**: it may be the secret.
- Severities are `error`, `warning` and `info`. One it does not know is
  read as `info`.
- A finding is a **secret** when its severity is `error` and its rule is
  one of preflight's credential rules (`PF001` to `PF003`, or a name that
  starts with `secret`).
- Exit codes 0 (clean) and 1 (findings) are both answers. Anything else is
  shown as a problem with preflight, in words.
- A newer `schema_version` is read as far as it can be and flagged. A field
  it does not know is ignored.
- It is run only in clones with uncommitted changes, only when those
  changes are different from last time (a hash of the status and of each
  changed file's size and time), and at most three clones a pass.

## Telegram

One task, once a minute, decides whether something is due: the digest in
the four hours after its time, an alert for a need that is new since the
last look, the weekly review on Sunday. Then it calls `sendMessage`. That
is the whole integration, and deliberately so: there is no code that
receives anything. What Conductor waits for is said by its kind only, never
with a mission's name, project or title, and a project gone quiet is only
counted in the digest.

## The page

- **React and Vite**, built to static files. No server rendering: the
  server is on the same machine and the API answers in milliseconds.
- **TanStack Query** is the page's only cache. Answers are fresh for 20
  seconds, asked again every minute, and at once when an event names their
  topic. A view keeps showing what it had while the next answer loads, so
  nothing jumps.
- **Charts are hand-drawn SVG**, about a dozen small components. The
  design's rules for charts (a question as the title, one axis, text in
  text colours, a table view of every chart, palettes checked for colour
  blindness in light and dark) were easier to meet exactly by drawing them
  than by bending a chart library, and the page ships less.
- **State lives in the address** where it can: a repository filter can be
  bookmarked and shared.
- **The theme is applied before the first paint** by a small script file,
  not inline, because the content security policy allows no inline script.
- **Installable**: a web manifest with shortcuts. There is no service
  worker, because there is nothing to cache for offline use: without the
  local server there is no data.

## Choices

### Hono, not Fastify

Both would do. The server has about twenty routes and one stream.

- **Hono is built on the web's own `Request` and `Response`.** A test calls
  `app.request('/api/v1/overview')` and gets a `Response`: no port, no
  server to start and stop, so the tests stay fast. The security
  checks are tested the same way, with the exact headers an attacker would
  send.
- **Small.** Hono has no dependencies of its own, and its Node adapter
  depends on nothing else. For a program that holds a token, fewer packages
  is a security property.
- **Streaming is plain**: the SSE route returns a `ReadableStream`.
- **What Fastify would have given**: schema-based serialisation and a large
  plugin ecosystem. Neither is needed: answers are small, come from one
  process and are validated at the edges with zod.

### `node:sqlite`, not `better-sqlite3`

- **No native build.** `better-sqlite3` compiles, or downloads a binary,
  for each platform and Node version. On Windows, the main platform here,
  that is the most common way an install fails. `node:sqlite` is part of
  Node.
- **Synchronous is right here.** One process, one writer, queries that
  take microseconds. There is nothing to wait for.
- **The cost**: it needs **Node 22.13 or newer**, where it stopped needing
  a flag. That is why the floor is 22.13 and not 20. It is also a newer
  API than `better-sqlite3`; the cache layer is small enough to move if it
  had to.

### A cache, not a live proxy

The page could ask GitHub directly each time. It does not, because then
every view would wait for the network, the rate limit would depend on how
often you look, and nothing would work offline. The price is that the page
can be up to a minute behind, which is why it always says how fresh it is.

### Polling, not webhooks

GitHub can push changes through webhooks, but only to a server that is
reachable from the internet. A local-first program has none, and should
not. So it polls, cheaply (see the budget), and the two local sources that
can push (the file watcher and the hooks) do.

### One process

The sync, the API and the scheduler share one process and one database
handle. There is no queue and no worker, because there is one user and
one machine. If the process stops, the cache is still a valid file and
`rp` still answers from it.

## Trade-offs and limits

What was given up, on purpose or for now:

- **Up to a minute behind.** By design; see above.
- **Only work that involves you.** Pull requests and issues are cached when
  you wrote them, reviewed them, are asked to review them, are assigned or
  are mentioned. The page is about what needs you, not a mirror of GitHub.
- **Commits on default branches only**, and only your own. Work on a
  branch counts when it is merged. (When you last worked on a project also
  looks at the branches of your clones, by date only.)
- **CI and events for at most 40 active repositories.**
- **Settings are read from a file**, not edited on the page. The Settings
  page shows them. A page that writes configuration would need a write
  path that does not exist anywhere else.
- **Desktop notifications need the page open**, since there is no service
  worker. Telegram is the answer for when it is closed.
- **Agents: Claude Code only**, by reading a format that is not public and
  may change. Sub-agent transcripts are not read. "Waiting" needs the
  hooks.
- **On Linux the file watcher sees less** (no recursive watching), so a
  change there can take until the next `local` pass.
- **One machine.** The cache is not synced between machines. Each runs its
  own.
- **Conductor is up to 15 seconds behind**, and what it said stops counting
  after 2 minutes without a good read. Its contract is still a proposal; the
  names of `meta`'s fields are assumed (see docs/conductor.md).
- **macOS and Linux are less tested than Windows.** The code paths exist
  and are unit-tested; the start at login and the credential store have
  only been run for real on Windows.

## Room to grow

- **Conductor** is built: missions move, approvals are needs, teams are
  trees in the Agents view, and finished missions are done. Still to come
  from its contract: its queues (`GET /queues`), and the field names of
  repo-pulse's own API that Conductor reads.
- **A tray app** with a small "needs you" popover, which would read the
  same API.
- **More agents**, as further readers that produce the same tally.
