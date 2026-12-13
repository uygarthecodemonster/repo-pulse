# Security

repo-pulse runs all day on your machine with a token that can read every
repository you have. This page says, in plain words, what it protects, from
whom, how, and what it does not protect against.

## Reporting a problem

Please do not open a public issue for a security problem. Use **"Report a
vulnerability"** under the Security tab of the repository on GitHub, which
reaches the maintainers privately. Say what you did, what happened and what
you expected. You will get an answer, and credit in the changelog if you
want it.

## What is worth protecting

1. **Your GitHub token.** It can read your private repositories, and with
   the scopes `gh` gives it, it could write to them. Conductor's read token
   too, if you use one: it reads the state of every mission.
2. **What your private work looks like**: the names of repositories,
   branches, pull requests and people, and what your agents are doing.
3. **Your repositories themselves**, on GitHub and on disk: nothing should
   be changed, pushed, merged or deleted by a dashboard.
4. **Your attention**: nobody else should be able to make the page show
   something, or make it act.

## Who could attack it

- **A web page you visit** while repo-pulse runs. It can make your browser
  send requests to `127.0.0.1`.
- **Another device on your network.**
- **Another program on your machine**, running as you or as another user.
- **Somebody who gets a copy of a file**: the cache, a log, a backup, a
  screenshot.
- **Data that repo-pulse reads**: a pull request's title, a branch name, a
  file name, a line of a session file, a mission's name, a swarm file in
  Conductor's folder, the marks in a session's environment. Somebody else,
  or an agent, may have written it.
- **A bug in repo-pulse**, or in something it depends on.

## The rules, and how each one is kept

### The server is reachable from this machine only

- It binds to `127.0.0.1` and to nothing else. There is no setting that
  changes this. Another device on the network cannot connect.
- **Every request is checked** before anything else looks at it:
  - `Host` must be `127.0.0.1:<port>` or `localhost:<port>`.
  - `Origin`, when the browser sends one, must be the server's own.
  - `Sec-Fetch-Site`, when the browser sends it, must be `same-origin` or
    `none`.
  - Anything else gets `403`.
- This is what stops a web page. A page on another site that sends a
  request to `127.0.0.1` carries its own origin and is refused. A page that
  uses **DNS rebinding**, pointing its own name at `127.0.0.1`, arrives with
  its own name in `Host` and is refused.
- The few requests that change something (snooze, dismiss, setting a
  project aside or taking it up again, "sync now", an agent's event) pass
  the same check, and their bodies must match a strict schema. All they can
  change is repo-pulse's own cache.
- The page is served with a strict content security policy:

  ```
  default-src 'self'; script-src 'self'; style-src 'self';
  img-src 'self' data:; font-src 'self'; connect-src 'self';
  manifest-src 'self'; worker-src 'self'; object-src 'none';
  base-uri 'none'; form-action 'self'; frame-ancestors 'none'
  ```

  No inline script, no other host, no framing. Together with
  `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`,
  `Referrer-Policy: no-referrer`, same-origin opener and resource policies,
  and a permissions policy that turns off the camera, the microphone,
  location, payment and USB. Answers of the API are never cached by the
  browser.

- Text that somebody else wrote (a title, a branch name) is shown as text.
  The page never builds HTML from it, and even if it did, the policy above
  would not run it.

### The GitHub token

- **Where it comes from.** From `gh auth token` at the moment it is needed.
  If `gh` has none, from the environment variable `GITHUB_TOKEN`.
- **Where it lives.** In the memory of the server process, inside an object
  that prints as `[redacted]` whatever is done with it. It is taken out in
  one place: the `Authorization` header of a request to `api.github.com`.
- **Where it never goes.** Not to the disk, not to the cache, not to a log,
  not into an error message, not to the page. The Settings page shows only
  where the token came from (`gh` or the environment). You are never asked
  to paste it anywhere.
- **Where it is sent.** To `https://api.github.com` only. A redirect is
  treated as an error, so the token cannot be led to another host.
- **If it stops working**, it is dropped and asked for again, so
  `gh auth login` takes effect without a restart.

#### Scopes

repo-pulse only reads. What it reads decides which scopes it needs:

| It reads                                               | Classic scope |
| ------------------------------------------------------ | ------------- |
| Your private repositories, their pull requests and CI  | `repo`        |
| Which organisations you are in, and their repositories | `read:org`    |
| Public repositories only                               | none          |

The token of `gh auth login` has both. **A classic `repo` scope cannot be
read-only**: GitHub has no narrower classic scope that reads private
repositories. That is why reading only is enforced in repo-pulse itself
(next section), not left to the token.

If you want GitHub to enforce it as well, create a **fine-grained personal
access token** with read-only access to Metadata, Contents, Pull requests,
Issues, Actions and Commit statuses, and put it in `GITHUB_TOKEN`. It is
used when `gh` has no token for `github.com`. Two things to know: a
fine-grained token covers one owner (you, or one organisation), and this
route is not covered by repo-pulse's tests the way the `gh` one is.

### GitHub is only ever read

- The client that talks to GitHub has two shapes of request: a `GET`, and a
  `POST` to `/graphql`. There is no other.
- Every GraphQL document is checked before it is sent, and one that holds a
  `mutation` or a `subscription` is refused. So a mutation cannot be sent by
  mistake, also not by a later change that forgets this rule.
- There is no code that merges, closes, comments, pushes, stars or deletes.
  Every action on the page is a link to GitHub, your editor opened at a
  line, or a command copied for you to run.

### Your repositories on disk are only ever read

- `git` is run from a short allow-list of commands that read: `status`,
  `for-each-ref`, `stash list`, `config --get-regexp`, `log`, and a few
  more of the same kind. A command that is not on the list is not run, and
  an argument that would write a file (`--output`) is refused.
- Every call runs with `--no-optional-locks` and with the file system
  monitor off, so that even reading leaves no lock and no changed index
  behind. It never prompts, and it is stopped after ten seconds.
- The address of a remote may hold a user name and a token. It is read to
  find the repository's owner and name, and is never stored.
- Your git identity's email address (`user.email`) is read to find when
  you last committed on any branch, and is never stored: only that date
  is. It is matched as fixed text, never as a pattern.
- `preflight` is run by repo-pulse the same way: `preflight check --all
--format json`, which reads. The matched text of a finding (which may be
  the secret itself) is never stored: only the rule, the file and the line.
- `git` and `preflight` get your environment without the GitHub tokens
  and without repo-pulse's own credentials: no `GITHUB_TOKEN`, `GH_TOKEN`
  or their enterprise forms, and none of repo-pulse's variables that name
  a token, a chat, a secret, a password or a credential
  (`REPO_PULSE_CONDUCTOR_TOKEN` and `REPO_PULSE_TELEGRAM_*` among them). A
  clone's hooks and config can name a program to run, and an agent may have
  written them; reading needs no credential, so repo-pulse hands none on.
  Other variables of your shell are passed on as they are. This holds for
  `git` and `preflight` only: the other programs repo-pulse starts (such as
  `gh`, the tools of the credential store and the browser) run outside your
  clones and get your environment as it is.

### The cache holds as little as it can

The cache is one SQLite file in your user profile. It holds what the page
shows: repositories, pull requests and issues that involve you, CI runs,
the feed, counts for your local clones, and metadata of agent sessions.

- **Never a token**, of GitHub, of Telegram or of Conductor.
- For your commits: when, where, how many lines, and whether you committed
  it yourself, not who did. **No commit messages.**
- For your clones: counts, branch names and when you last committed
  there. **No file names, no remote address, no email address.**
- From Conductor: ids, names, states, numbers, times, links and titles
  built from fixed wording, each text cleaned on the way in. **No prompt,
  question, report or output.** Agents' short names, which a lead
  chooses, are kept cleaned and cut to 120 characters. Conductor's address,
  its folder and your quiet thresholds are kept too, so that `rp` and the
  MCP server read the same settings as the page.
- For a project you set aside: the reason in your own words and the last
  day. It is shown on the page and served by repo-pulse's local API, never
  sent to Telegram or given to the MCP tools.
- It is as private as your repositories are, so it is protected the way
  your home folder is. It is not encrypted: somebody who can read your
  files can read it. Deleting it loses nothing that cannot be fetched
  again, except what you snoozed or dismissed and history that is kept only
  here.

### Agent sessions: metadata only

Claude Code writes what happens in a session to a file. Those files hold
your prompts, the answers and the contents of your files. repo-pulse reads
them and **keeps only**: times, the folder and the branch, the names of
the tools that were used and how often, token counts, and whether the
session is working, waiting or done.

- **Never stored and never shown**: prompts, answers, file contents, and
  the input and output of tools.
- To mark commits that an agent likely made, a shell command is looked at
  for `git commit` and nothing else. The command is not kept.
- A session's short title can be shown, if you turn on `claude.titles`. It
  is off by default, because a title can say what you are working on.
- The reader accepts what it recognises and skips the rest. A format it
  does not know is reported as "not recognised", never guessed at.

### The hooks, the status line and the MCP server

- `repo-pulse claude install-hooks` copies Claude Code's settings file
  first, adds four hooks and touches no hook that was already there.
  `uninstall-hooks` puts the file back.
- A hook sends one small message to `127.0.0.1`: which session, which
  folder, what happened. It gives up within a second, never blocks Claude
  Code and never fails a session, also when repo-pulse is not running.
- The MCP server's tools only read the cache. They are marked read-only,
  and none of them returns a secret's text, a prompt or a file's contents.

### Conductor: read only, on this machine only

Off until you set `conductor.url`. The whole integration is in
[docs/conductor.md](docs/conductor.md); what matters for safety is here.

- **Only `GET`.** The client that talks to Conductor sends nothing else, to
  one fixed path (`/api/status/v1`). Nothing on the page, in `rp`, in the
  MCP server or in Telegram answers, approves, starts or stops anything in
  Conductor. Every action is a link to Conductor's own page, where you act
  in your own session.
- **Only to the address you set.** `conductor.url` must be an address on
  this machine (`127.0.0.1`, `localhost` or `[::1]`) with its port written
  out and nothing else. There is no default, so the read token is never
  sent to whatever happens to listen on a common port. A redirect is
  treated as an error, so the token cannot be led elsewhere.
- **The read token** comes from `REPO_PULSE_CONDUCTOR_TOKEN` or from the
  credential store, never from the configuration file (a file that holds a
  token is refused, without repeating it). It is kept in memory inside an
  object that prints as `[redacted]`, taken out only to build the
  `Authorization` header, and never written to the disk, the cache, a log,
  an error message, the page or an address. A failed request is kept as its
  kind only, because an error's message can quote a header or a body.
- **Answers are bounded.** A read gives up after 3 seconds and after 1 MiB,
  and keeps at most 500 missions, 200 items and 200 agents of one answer.
  Each answer is checked with a schema; every text is put on one line,
  stripped of invisible, reordering and hiding characters, and cut to a
  fixed length. Ids, states and codes must match a narrow pattern.
- **Links go to your Conductor only.** A link from Conductor is used only
  when it leads to this machine on the configured port, without a user name
  or password, and it is then rebuilt on the configured address. Anything
  else is replaced by Conductor's fixed page for that object.
- **Swarm files are read with care.** An agent can write in Conductor's
  folder, so a swarm file must itself be a plain file, not a link (on
  Windows this is checked just before it is opened, so the folders above
  it are not checked), is read up to 1 MiB within 2 seconds, and is never
  written. Nothing
  under Conductor's folder is ever written or scanned for clones.
- **Session marks are checked.** The hook copies Conductor's marks from a
  session's environment only when the mission id and the contract are both
  set, and each value must match its pattern. Nothing else from the
  environment travels with them.
- **Send a team starts nothing.** It opens Conductor's form for a new
  mission, filled in with repo-pulse's own fixed words and a short ref, and
  never a folder's path. It is never offered for a secret, and the MCP
  tools never hand it out.
- **The demo's stand-in** is a small server on `127.0.0.1` that answers
  only `GET`, only requests whose `Host` is its own address, with its own
  random token and invented data. Its pages cannot be framed.

### Telegram: outbound only

Off unless you turn it on.

- **The bot accepts no commands.** The only thing repo-pulse ever calls is
  `sendMessage`. It never asks for updates and never sets a webhook, so
  there is no way to control repo-pulse, or to ask it anything, through
  Telegram.
- **The bot's token and the chat** come from environment variables or from
  the credential store of your operating system. Never from the
  configuration file: a file that holds one is refused. They are never
  logged and never part of an error message.
- **A message leaves your machine**, so it says less than the page. A
  private repository is counted and not named, unless you set
  `telegram.name_private`. A secret is only ever "a secret in uncommitted
  work". What Conductor waits for is only ever its kind: never a mission's
  name, its project or a title. The reason you set a project aside is never
  sent. Nothing from a file, a comment or a session is ever in a message.

### Your shell profile and your startup

- `repo-pulse shell-init` prints lines for you to paste. It never edits a
  profile.
- `repo-pulse install` sets up a start at login **as you, without admin
  rights**: a scheduled task on Windows, a launch agent on macOS, a user
  service on Linux. `uninstall` removes exactly what `install` made.

### Nothing else leaves the machine

repo-pulse talks to `api.github.com`, to `api.telegram.org` if you
turned that on, and to Conductor on this machine if you set its address.
There is no telemetry, no update check, no crash report, and no font,
script or picture from another host.

## What it does not protect against

Being honest about the limits is part of the model.

- **Another program running as you.** It can read the cache, run
  `gh auth token` itself, or talk to `127.0.0.1` with any `Host` it likes.
  repo-pulse does not try to defend against your own account: nothing
  could. It does make sure it adds no new way in from outside it.
- **Another user on the same machine** can connect to `127.0.0.1` as well.
  On a machine that you share with people you do not trust, do not run it.
- **The cache is not encrypted.** Use your operating system's disk
  encryption.
- **A token with more rights than needed.** With `gh`'s token, reading only
  is repo-pulse's promise, kept by its code and its tests, not GitHub's.
  Use a fine-grained token if you want both.
- **What you choose to share.** A screenshot of the page shows your
  private work. `repo-pulse demo` exists so that a picture never has to be
  taken from a real account.
- **The programs it starts.** `git`, `gh` and `preflight` are run from your
  `PATH`, or from the path you configured. If one of those is replaced by
  something hostile, repo-pulse runs that.
- **A program at Conductor's address.** Whatever listens at the address in
  `conductor.url` gets the read token and can pretend to be Conductor: it
  can make up missions and choose which of its own pages the links open.
  Set the address to the port your Conductor really uses. The token opens
  Conductor's reads only, and links can never leave that address.
- **Its dependencies.** They are few and pinned in the lockfile, but a
  problem in one of them is a problem here.

## How this is checked

- The tests include the checks on `Host`, `Origin` and `Sec-Fetch-Site`,
  the headers, the refusal of mutations and of git commands that write, and
  that the token does not appear in errors or in anything stored.
- Conductor's client is tested against the stand-in: that it sends only
  `GET`, follows no redirect, stops at the size and time limits, keeps no
  error message, and reads a broken, cyclic or oversized answer calmly.
- The end-to-end tests check that the page asks no other host for
  anything.
- Fixtures and pictures are invented. A rule of the project is that no real
  repository name, user name or other data from a real account is ever
  committed.
