# Coppicer: watching your teams of agents

Coppicer is a separate program that starts and runs teams of coding agents
on your projects. repo-pulse can be the one place where you watch them:
what a team waits for, which teams are at work, which finished, and how
each team is built.

**repo-pulse watches, Coppicer acts.** repo-pulse only reads what
Coppicer says about itself and links to Coppicer's own pages. You answer,
approve, start and stop in Coppicer. This is the promise repo-pulse already
makes about GitHub.

It is off until you give it Coppicer's address. Without one nothing is
read from Coppicer, but sessions it marked are still grouped as teams in
the Agents view, from hook events only. The two programs agree on a small
contract, version 1. Coppicer's side of it is in Coppicer's
repository, in `docs/command-center/INTEGRATION.md`. This page is
repo-pulse's side. Coppicer was called Conductor until December 2026; the
rename kept the contract at version 1, and the names below that changed
with it say what they were called before.

## What it does, and what it never does

- **It only reads.** Every request to Coppicer is a `GET` to its status
  API, under `/api/status/v1`. No button, command, MCP tool or Telegram
  message answers, approves, starts, stops or changes anything in
  Coppicer. Every action on the page is a link into Coppicer.
- **It keeps no content.** It keeps only ids, names, states, numbers,
  times, links and titles that Coppicer builds from fixed wording. It never
  keeps a prompt, a goal, a question's wording, a report or output.
  Coppicer does not send them, and repo-pulse would not keep them if it
  did.
- **Every text is cleaned.** A name or title from Coppicer is put on one
  line. Characters that are invisible, that turn text around or that hide
  text are taken out, and the text is cut to a fixed length (120 characters
  for a name, 300 for a title, 80 for anything else). Ids, states and codes
  must match a narrow pattern, or they are not used.
- **It never writes under Coppicer's home folder, and never scans it.** An
  agent's worktree is not one of your projects, so it is not counted as a
  clone. The swarm files there are read, never written.
- **Mission names stay on this machine.** Telegram only ever says what kind
  of thing Coppicer waits for ("Coppicer is waiting for you"). It never
  names the mission, its project or what it asks. Desktop notifications
  leave Coppicer out altogether.
- **It is calm when Coppicer is away.** Coppicer not running is a normal
  state. It is said in one place, and everything else works.

## Turn it on

In `config.toml`:

```toml
[coppicer]
url = "http://127.0.0.1:3000"
```

and restart repo-pulse. Use the port your Coppicer listens on. The section
was called `[conductor]` before; a file that still has that section is
refused, with a line that says to call it `[coppicer]`.

- `url` must be an address on this machine (`127.0.0.1`, `localhost` or
  `[::1]`), over `http` or `https`, with its port written out and nothing
  after it: no path, no query and no user name. Anything else is an error
  when the configuration is read. There is no default address, on purpose:
  the read token goes to this address, and many other programs listen on
  port 3000.
- `home` is Coppicer's folder. It defaults to `~/.coppicer`, or to
  `COPPICER_HOME` when that is set. Its names before, `~/.conductor` and
  `CONDUCTOR_HOME`, are not read. repo-pulse reads the teams' swarm files
  there, and knows a session as a team's by the folder under it that the
  session works in. It never scans the folder for clones, so `home` must
  not hold one of your `scan.roots`: the configuration is refused if it
  does.

The Settings page shows how it stands, where the read token comes from, and
when Coppicer was last read.

## The read token

Coppicer can ask for a read token. That token opens its status reads and
nothing else. repo-pulse looks for it in two places, in this order:

1. The environment variable `REPO_PULSE_COPPICER_TOKEN`.
2. The credential store of your system, under the service `repo-pulse` and
   the account `coppicer-token`.

The names it had before, `REPO_PULSE_CONDUCTOR_TOKEN` and the account
`conductor-token`, are not read. If you kept a token under them, store it
again with a command below, then delete the old entry, so no stale token
stays behind: `cmdkey /delete:repo-pulse:conductor-token` on Windows,
`security delete-generic-password -s repo-pulse -a conductor-token` on
macOS, `secret-tool clear service repo-pulse account conductor-token` on
Linux.

Each of these commands asks for the token, so it does not end up in the
history of your shell. Each one replaces a token that is already stored.
The Settings page offers the same command when a token is missing.

**Windows** (Credential Manager):

```powershell
cmdkey /generic:repo-pulse:coppicer-token /user:repo-pulse /pass
```

**macOS** (Keychain):

```sh
security add-generic-password -U -s repo-pulse -a coppicer-token -w
```

**Linux** (Secret Service, with `secret-tool` from libsecret):

```sh
secret-tool store --label="repo-pulse Coppicer token" service repo-pulse account coppicer-token
```

What happens to it:

- **Never from the configuration file.** A file that holds a token is
  refused, and the value is not repeated in the error.
- **Only printable characters, no spaces, at most 512.** Anything else is
  treated as no token, because a header cannot carry it.
- **Kept in memory only.** It is never written to the disk, the cache, a
  log, an error message or the page, and never put in an address. The
  Settings page shows only where it came from.
- **Sent to one place.** It goes in the header `Authorization: Bearer
  <token>`, only to the address in `coppicer.url`. A redirect is treated as
  an error, so the token cannot be led anywhere else.
- **Kept out of the programs repo-pulse starts in your clones.** `git` and
  `preflight` run without `REPO_PULSE_COPPICER_TOKEN` in their
  environment.
- **Read once, then kept.** While there is none, both places are looked at
  again every 10 minutes. If Coppicer refuses it, it is dropped and looked
  for again, at most every 10 minutes. A token that you add or fix takes
  effect without a restart.

A Coppicer that asks for no token is read without one.

## Where it shows

Nothing gets a new page or a new colour. Each thing goes where work of its
kind already goes.

| From Coppicer                                        | Where                    | How                                                                                                       |
| ---------------------------------------------------- | ------------------------ | --------------------------------------------------------------------------------------------------------- |
| Approvals and questions waiting for you              | Needs you, **now**       | One card per mission: "3 approvals and 1 question waiting in Payments retry". "Answer in Coppicer"        |
| A mission that failed                                | Needs you, soon          | The reason in words, and how many parts were left undone. "Open result"                                   |
| A mission ready to review                            | Needs you, soon          | "9 files changed, +340 −52, checks passed". "Review result"                                               |
| A mission held at its budget                         | Needs you, soon          | Each budget that is used up: "Spend $10.00 of $10.00 (estimated)". "Open mission"                         |
| A running mission that has stalled                   | Needs you, soon          | "No progress for 25 min". "Open mission", and "Send a team" to take over                                  |
| A running mission                                    | Moving                   | Agents done of total, spend against its limit, time since its last progress. "Show team" goes to its tree |
| A mission paused in Coppicer, or everything on hold  | Moving, last             | "Paused in Coppicer", "Everything is on hold in Coppicer", or "Coppicer's kill switch was used"           |
| A mission completed and accepted or merged           | Done this week           | A row and a brick in the week's picture. In the weekly review, listed and counted per week and project    |
| A team and its agents                                | Agents, under "Teams"    | An outline, with budgets, state words and a link to each agent                                            |
| Live agents in a project                             | The fleet                | Counted in the tile's words and its tooltip                                                               |

- **Your turn comes from Coppicer's attention list, and nothing else.** An
  agent asks its lead first, so an agent's own state never makes a need. A
  mission that failed last month and was dealt with in Coppicer is history,
  not something to do. A stalled mission is the one exception: the contract
  has no attention item for it.
- **One need per mission.** A mission with several reasons shows the first
  of: waiting, failed, held at its budget, ready to review, stalled. A
  mission that needs you is not also in Moving.
- **Grouped approvals link to the oldest one.** The contract has no link to
  a list of one mission's items, and repo-pulse does not build one.
- **An approval past its time is gone.** Coppicer has already denied it,
  so it is never shown.
- **Nothing is stalled while everything is on hold.** When Coppicer holds
  every team, or its kill switch was used, each open mission shows as
  paused instead.
- **Done counts a mission and its pull request apart.** A mission whose
  result was merged is one thing done. A pull request of yours that it
  merged, if there is one, is counted as a merge of its own: they are two
  things, in two places.
- **Failure reasons** are shown in words: `lead_failed` "Its lead failed",
  `budget_cap` "It ran out of budget", `recalled` "It was recalled",
  `killed` "It was stopped with the kill switch". A code repo-pulse does not
  know yet is shown as "Reason: <code>".

## How it stands, in one place

When Coppicer cannot be read, a muted line beside the sync time says so,
and the Settings page has the whole story. Nothing turns red, and no other
place shows an error about Coppicer.

| State              | Beside the sync time                     | What it means                                                         |
| ------------------ | ---------------------------------------- | --------------------------------------------------------------------- |
| Off                | nothing                                  | `coppicer.url` is not set                                             |
| Connecting         | nothing (the tooltip says it)            | Coppicer has not been read yet at this address                        |
| Connected          | nothing (the tooltip gives the age)      | Read well                                                             |
| Not connected      | "Coppicer not connected"                 | Nothing answers at the address. Normal while Coppicer is not running  |
| No status API yet  | "Coppicer has no status API yet"         | Something answered, but `meta` was not found                          |
| Needs a read token | "Coppicer needs a read token"            | Coppicer asked for a token and none was found                         |
| Refused the token  | "Coppicer refused the read token"        | Coppicer did not accept the token that was sent                       |
| Different contract | "Coppicer speaks a different contract"   | It speaks another version. Nothing more is read until both agree      |
| Not understood     | "Coppicer's answer was not understood"   | An answer that is not one of Coppicer's, or a redirect                |

On a mismatch, Settings names both versions: "repo-pulse speaks contract 1;
this Coppicer speaks 2."

Whatever the state, Settings also says when sessions marked with another
contract were left out, and how many swarm files speak another contract
("2 swarm files speak contract 2; repo-pulse speaks 1. They are ignored.").
None of this is said anywhere else, or as an error.

## Live, and last known

What Coppicer said is **live** while it is connected and was read well in
the last two minutes. Only live data raises a need or puts a mission in
Moving. An approval that was read ten minutes ago may have been answered
since.

When it is not live, what was read is kept and shown with its age:

- Needs you and Moving show nothing of Coppicer.
- The Agents view keeps the last known teams, each with where it came from
  and when ("Last known, from Coppicer, 14:02").
- Done keeps finished missions. That is history.
- A team's sessions behave as ordinary agent sessions again, so an agent
  that waits for you is never lost while Coppicer is away. One that waits
  is in Needs you, in the Agents view's Waiting lane and on its
  repository's page; one at work is in Moving. Each still leads to its
  mission in Coppicer: "Open mission" beside it, or its title in Moving.

When the last good read is more than a minute old, a need from Coppicer
says when it was read ("As of 14:02").

## Teams

Each team gets a section under "Teams" in the Agents view. The section has
the mission's state, its project, how many agents are done, its budgets as
text with a thin bar, where the tree came from, and a link to the mission.
Under it is the team as an outline: each agent with its state, its name,
how long it ran, its spend and "Open agent". An agent whose marks give no
id (only its folder named its team, or the hook had no valid agent id) has
"Open mission" instead.

Above the teams, the page's "Waiting for you" lists the teams that wait
for you: first one that asks something, with "Answer in Coppicer", then,
in the order Needs you has them, one ready to review, with "Review result",
and one held at its budget, with "Open mission". Each card says what its
need in Needs you says, and "Show team" goes to its outline. A team whose
lead is "Waiting for you" is found there, not only in its outline. A
mission that failed and asks nothing is in Needs you only: a failure waits
for no answer, so a review or a budget it also has does not make its lead
wait. The lane shows what Coppicer still waits for, so a team stays in it
when you snoozed or dismissed its need, or set its project aside.

The tree comes from the first of these that exists:

1. **Coppicer's status API**, while it can be read ("From Coppicer, 8 s
   ago").
2. **The swarm file** Coppicer leaves at
   `<home>/missions/<mission>/swarm.json`, read only while Coppicer is not
   connected ("Last known, from the swarm file, 14:02").
3. **The sessions' marks**, from the hook or from the folder a session
   works in ("From hook events").

A swarm file can be written by an agent, so it is read with care:

- only when the file itself is a plain file, not a link (on Windows this
  is checked just before it is opened)
- at most 1 MiB, and given up after 2 seconds
- at most 12 files on one round
- only for open missions in the cache, or missions named by a session's
  marks in the last 7 days
- only when it speaks contract 1. One that speaks another is left out and
  counted. Settings says how many there are once every file has had its
  turn, which can take a few rounds, as after a restart. The count goes
  when Coppicer is connected again or turned off

If a swarm file is older than the newest hook event of its team, its agents
show as "Unknown": the file cannot say what they do now.

| Coppicer's state                      | Shown as                                                          |
| ------------------------------------- | ----------------------------------------------------------------- |
| `working`                             | Working                                                           |
| named by an item that waits for you   | Waiting for you                                                   |
| `failed`, and named by such an item   | Failed                                                            |
| `failed`, and not named               | Failed, without colour                                            |
| `approval`, `stuck`, `review`         | Waiting on its team, unless an item names it                      |
| `blocked`, `waiting`                  | Waiting on its team                                               |
| `queued`                              | Queued                                                            |
| `held`, `capped`                      | Paused                                                            |
| `done`                                | Done                                                              |
| `stopped`                             | Stopped                                                           |
| anything else                         | Unknown                                                           |

- An agent that waits on its team, is queued, is paused or is unknown is
  drawn without colour. Only Coppicer's attention list makes an agent
  "Waiting for you", or "Failed" in the colour of a failure. An agent is
  drawn at work only while Coppicer is live. A budget bar stays neutral
  and turns amber only while the mission is held at its budget.
- A tree is drawn safely whatever it says. An agent whose parent is missing,
  or whose chain of parents makes a loop, is drawn at the top. A team shows
  at most 200 agents and three levels of indent.
- Teams are shown while their mission is open, for 24 hours after it ended,
  and for 7 days after one of its sessions was last seen. At most 20 teams
  are shown, with at most 60 sessions each.
- While Coppicer is live, a team's sessions belong to the team. They are
  listed with it, and left out of Needs you, Moving, the Agents lists and
  the MCP tools. What waits there is Coppicer's to say.
- While Coppicer is connected, a line above the teams gives its own
  budgets and how much of each usage window is used: "Coppicer: today
  $4.20 of $25.00 (estimated) · Claude plan 62% of the window, resets at
  16:00". While it is live, it also says when everything is on hold or the
  kill switch was used. "Open Coppicer" beside it goes to Coppicer's front
  page, the configured address.

### How a session is known to be a team's

Coppicer marks every session it starts. repo-pulse reads the marks in two
ways.

- **The hook** (`repo-pulse claude install-hooks`) copies
  `COPPICER_CONTRACT`, `COPPICER_MISSION_ID`, `COPPICER_AGENT_ID`, `COPPICER_PARENT_ID`,
  `COPPICER_DEPTH`, `COPPICER_AGENT_NAME` and `COPPICER_PROJECT` from the
  session's environment onto each event. It does so only when the mission id
  and the contract are both set, never on the prefix alone:
  `COPPICER_AGENT_PORT` is not a mark. The old `CONDUCTOR_` names are not
  read, since an unrelated program sets `CONDUCTOR_PORT` in its own
  workspaces. Each value must match its pattern, or it is left out. The
  latest valid marks win.
- **The folder.** A session that works under
  `<home>/worktrees/<project>/<mission>/<agent>` belongs to that mission,
  even when no hook marked it. Only the path is looked at.

A session whose marks name another contract, or one the hook could not
read, is counted once and left out. It is not grouped by its folder either:
neither side guesses. A marked session counts for its project wherever a
session does: for agent hours, for activity and for the last time you
worked there.

## Send a team

"Send a team" opens Coppicer's form for a new mission with the project and
a task filled in. **It starts nothing.** You choose and confirm in
Coppicer, or close the page.

```
http://127.0.0.1:3000/missions/new?repo=tidewater%2Fharbor-api&task=Pick%20up%20harbor-api%20again%3A%20it%20has%20been%20quiet%20for%205%20weeks.&source=repo-pulse&ref=n3f9c2a1b7d4e605
```

- `repo` is the repository's `owner/name`, spelled as GitHub spells it.
- `task` is in repo-pulse's own fixed words, at most 500 characters:
  "Pick up <name> again: it has been quiet for 5 weeks.", "Take over from
  the stalled mission <name>." or "Work on <name>.".
- `source` is always `repo-pulse`.
- `ref` is `n` and 15 hex digits made from the need's id, because an id can
  hold a folder's path. `GET /api/v1/needs/<ref>` gives that need back with
  its full id, so Coppicer can check where the link came from.
- Every value is percent-encoded UTF-8, a space as `%20` and a `+` as
  `%2B`, so Coppicer can decode each one on its own.

It is offered on a project gone quiet (its first action), on a stalled
mission (under more) and in the header of a repository's page. It is
offered only while `coppicer.url` is set, and only for a repository on
GitHub that the cache knows and that is not archived. It is never offered
for a secret or for a folder that is not on GitHub, and the MCP tools never
hand out its link.

## Gone quiet, and set aside

These two work with or without Coppicer.

**A project gone quiet** is raised, at the lowest urgency, when your own
work there stopped long enough ago: 21 days by default
(`neglect.quiet_days`), or the number of days set for that project in
`neglect.projects`. 0 turns it off.

- **Your own work only**: your commits, your agent sessions placed in the
  project, Coppicer's missions there, and your own pull requests. A push to
  GitHub does not count, because bots and other people push too.
- Your commits are those on GitHub's default branches, and, in each local
  clone, the latest one that its git identity (`user.email`) wrote and
  committed itself on any of its branches or remote-tracking branches,
  pushed or not. So a feature branch you push for weeks without a pull
  request counts, and someone else merging it does not. A commit is
  dated by when it was written, so a rebase does not move it. Coppicer's
  team branches (`coppicer/…`) are left out, even when you check one out
  to look over a team's work: their agents commit as you, and a team
  counts by its mission. Once you merge a team's branch into one of yours,
  its commits count. Without a `user.email`, a clone counts only as below.
- A local clone's checked-out commit counts only when the clone has no
  remote, or when that commit is not on the remote yet. A pull would move it
  otherwise. So a clone of a GitLab or Bitbucket repository with no
  `user.email` counts only through its sessions.
- A pull request of yours is dated by when it last changed. A reviewer's
  comment changes it too, so it starts a new quiet spell. That is a choice:
  a pull request that others work on is not a project you left.
- A project is watched when you worked there in the last year, or when it
  is named in `neglect.projects`. Archived repositories and forks of someone
  else's are never raised. Neither is a clone of a repository the cache does
  not know, unless it is named. A project with no known work of yours is
  not raised.
- A named project is watched past the year only while the cache still holds
  your last work there. Your commits and agent sessions are kept for 372
  days, about a year, so a named project quiet for longer stops being
  raised, unless something kept for longer still dates it: an open pull
  request of yours, a Coppicer mission the cache still keeps (an
  unfinished one while Coppicer lists it, a finished one for 400 days
  after it ended), or a clone whose checked-out commit is on no remote
  yet. It is then dated by that, so the quiet spell shown can be longer
  than it really is.
- It is raised once per quiet spell. The title grows ("quiet for 3 weeks",
  then "4 weeks") under the same id. A dismiss holds until you work there
  again.
- It says what you left open: your open pull requests, unpushed commits,
  uncommitted work, and Coppicer's unfinished missions there while
  Coppicer is live.
- Its first action is "Send a team" when that is offered, else "Open in
  editor", else "Open on GitHub". It never sends a Telegram alert: the
  digest only counts it.

**Setting a project aside** is you saying "not now". A need has "Set
aside this project…" under more, and a repository's page has "Set aside…".
You give a reason (up to 200 characters), a last day, and whether the break
ends early when you work on the project again.

- It is kept in repo-pulse's cache only (`project_pauses`), and changes
  nothing on GitHub, in Coppicer or in your clones. It takes effect at
  once, and the message that confirms it offers Undo. "Resume project"
  ends it.
- The last day is a day on the calendar of this machine, from today up to
  366 days ahead. The break holds until that day is over.
- "End early" counts only what you start after you set it aside: a mission
  by when it was started, a pull request by when it was opened, and a
  commit only when you committed it yourself, on GitHub or in a local
  clone. A team already at work, a reviewer's comment, or someone else
  merging your pull request does not end your break. Nor does a merge or
  an edit you make through GitHub (its website, `gh`, the API or
  auto-merge), which GitHub commits itself.
- While it lasts, the project's tile is dimmed with a pause mark, its health
  does not count it as quiet, and it is never raised as gone quiet. Its
  needs are put away, except those that must not wait: a secret, an agent
  waiting, Coppicer waiting, and a mission held at its budget. Needs that
  are put away this way are not counted as hidden or logged as cleared.
- The reason is your own words. It is shown on the page and served by
  repo-pulse's own local API (in `needs` and the overview), never sent to
  Telegram and never given to the MCP tools.
- Breaks that ended are removed by the hourly statistics task. That task
  runs only when GitHub can be reached.

## How often, and how much

- The `coppicer` task runs every 15 seconds while `coppicer.url` is set.
  A round reads `meta`, then `attention`, then `missions`, then the trees of
  up to 4 open missions, those read longest ago first.
- Each address is asked for at most every 5 seconds (`meta`, `attention`)
  or every 15 seconds (the rest), as contract §5.5 asks. A read that would
  come too soon reuses what was read, so "Sync now" cannot go faster. A `429`
  is treated the same way.
- The last answer's `ETag` is sent back, so an unchanged answer costs
  almost nothing.
- A read gives up after 3 seconds and after 1 MiB, whatever the answer says
  about its length.
- At most 500 missions, 200 attention items, 200 agents per tree and 20
  usage sources are kept from one answer.
- Missions are kept for 400 days after they ended, as the history of what
  was done. An unfinished mission Coppicer no longer lists is kept for 30
  days after it was last read, and at most 5,000 are kept. The `coppicer` task does
  this cleaning itself, once a day, so it works without GitHub.
- When the address changes, everything read from the old one is forgotten.

## What repo-pulse reads, in detail

The contract names the reads and their fields. Where it leaves room,
repo-pulse reads leniently and sticks to these assumptions:

- **The envelope must be right.** Every answer must carry the integer
  `contract` and, for a list, a valid `generatedAt` and the list. Otherwise
  the answer is not understood. A `contract` other than 1 is a mismatch.
- **The list's name.** `missions` or `items` for missions, `items` or
  `attention` for the attention list, `agents` or `items` for a tree. One
  mission by its id, when it is read, may come under `mission` or as the
  answer itself.
- **`meta`'s field names are not fixed by the contract.** It must say
  `"name": "coppicer"` and its `contract`; an answer that says
  `"conductor"`, its name before, is not understood. `generatedAt` may be
  missing.
  The rest is read under the names Coppicer is likely to use: `onHold` or
  `held`, `killSwitch` or `killed`, `budgets` with the known keys `spendUsd`,
  `tokens`, `minutes`, `agents` and `liveAgents`, `usage` entries with
  `name` or `source`, `usedShare` or `share` (from 0 to 1, or a percent;
  a value of 1 or less is taken as a share, so 0.5% would read as 50%),
  and `resetsAt`, and `attention` or `waiting` for the count.
- **The global spend is taken as per day.** The line in the Agents view says
  "today".
- **Each item is read on its own.** An item that is not right is skipped and
  counted, never logged. An item with an id that came before is skipped
  too: the first one stays.
- **What is new is kept, not refused** (contract §6). An attention kind
  repo-pulse does not know is kept as "other", which asks something of you.
  A mission state it does not know is "Unknown", shown and never in Moving.
  An agent state it does not know is "Unknown". A result outcome it does not
  know is left empty. A failure reason it does not know is kept and shown
  as its code.
- **Links.** A link from Coppicer is used when it leads to this machine on
  the configured port, over `http` or `https`, with no user name. It is then
  rebuilt on the configured address. A link to Coppicer's front page leads
  to no object, so it does not count. An object without a usable link gets
  its fixed page from contract §5.3 (`/attention/<id>`, `/missions/<id>`,
  `/missions/<id>/agents/<agent>`, `/missions/<id>/result`). An agent with
  no id, and a team's session shown with your own, link to their mission's
  page. Coppicer's own line and hold link to its front page, `/` on the
  configured address: §5.3 does not list it, so repo-pulse assumes
  Coppicer serves one there. So every item has a link, and it always goes
  to the Coppicer you named. With no `coppicer.url`, nothing links to
  Coppicer.
- **The token** is sent as `Authorization: Bearer <token>`. The contract
  says "in the `Authorization` header" without a scheme.
- **`/queues` and one mission by id** are not read yet.

## What Coppicer can read from repo-pulse

repo-pulse serves its own read-only API on `127.0.0.1`, under `/api/v1`:
`meta`, `repos`, `needs` and `needs/<id>`. The contract's section 2 lists
the fields Coppicer would use there. Some of them differ from what
repo-pulse serves:

- `meta` has `name`, `version`, `contract` and `lastSyncAt`, as asked.
- `repos` answers `{ "repos": [...] }`, each with `id` (`owner/name`, or
  `local:` and a folder), `ci.state`, `needs`, `openPullRequests`,
  `openIssues`, `local` and `lastActivityAt`. It has no `repo`, `path`,
  `defaultBranch` or `stalePrs`.
- A need has `id`, `kind`, `urgency`, `repo`, `title`, `evidence`, `risk`,
  `since`, `primary` and `more`. It has no `severity`, `reason`, `ref`,
  `ageMin` or `url`. The link is the `target` of `primary`.
- `needs` also lists the `mission-*` kinds. Those are Coppicer's own items,
  and Coppicer should leave them out.
- `needs` leaves out what a project set aside puts away. `needs/<id>`
  always finds a need, set aside or not.
- `needs` also has `aside`: the projects set aside, each with `repo`,
  `name`, `until`, `endsOnActivity` and `reason`, which is the user's own
  words.
- A need's `repo` is lower-cased, while a Send a team link carries GitHub's
  own spelling. Match `owner/name` without regard to case.

## Settled here, and still to settle

Of contract §9, this settles:

- **§9.1 (partly)**: the port is repo-pulse's `port` (4242 by default), the
  base path is `/api/v1`, and the field names are as above. Matching
  `owner/name` ignores case.
- **§9.3 (partly)**: `GET /api/v1/needs/<ref>` finds one item by the ref
  that a link carries. The page has no address of its own for one item
  yet.
- **§9.4**: repo-pulse relies on the hook events `SessionStart`, `Stop`,
  `PostToolUse` for shell commands, and `Notification`.
- **§9.5**: repo-pulse shows no prompt, goal, question, report or output
  of an agent. It links to Coppicer for that. Agents' short names, which
  a lead chooses, are shown cleaned and cut to 120 characters.
- **§9.6**: the polling limits suit repo-pulse. It reads every 15 seconds,
  and per address no faster than §5.5 allows.
- **The read token** comes from the environment or the credential store,
  never typed into repo-pulse.
- **The marks' prefix** is `COPPICER_`, and a session is marked only by
  `COPPICER_MISSION_ID` together with `COPPICER_CONTRACT` (contract §4.1).

Still to settle with Coppicer:

- the field-name gap above (§9.1)
- whether `repos` reports the local path (§9.2)
- a page address for one item, for Coppicer's link back (§9.3)
- `meta`'s field names, the Bearer scheme, and whether the global spend in
  `meta` is per day
- the words for agent states: Coppicer's draft says "Your turn",
  "Finished" and "Uncertain" where repo-pulse says "Waiting for you",
  "Done" and "Unknown"

## Try it without Coppicer

`repo-pulse demo` runs a stand-in Coppicer on this machine, on the port
after the demo's (or a free one when that is taken), with invented teams and its own token. It answers the
status reads the way Coppicer does, and it shows a plain page, "Stand-in
for Coppicer", at each address that a link goes to. The demo never reads
your own Coppicer, whatever your configuration says.
