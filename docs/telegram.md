# Telegram: the digest for when you are away from the computer

repo-pulse can write to you on Telegram, through a bot that is yours: a
digest in the morning, an alert when something cannot wait, and the weekly
review on Sunday evening.

It is off until you turn it on, and it only ever sends.

## What it does, and what it never does

- **It sends, and nothing else.** The only call repo-pulse makes to Telegram
  is `sendMessage`. It never asks for updates and never sets a webhook, so
  the bot reads nothing that anybody writes to it. There are no commands:
  nobody can control repo-pulse, or ask it anything, through Telegram.
- **The token is never in a file.** The bot's token and the chat come from
  the environment or from the credential store of your operating system.
  There is no setting for them: a configuration file that holds a
  `token` is refused. They are kept in memory while repo-pulse runs, and
  never written to the cache, to a log or to an error message.
- **A message says less than the page.** A message leaves your machine and
  is kept by Telegram, so:
  - a repository that is not public is counted but **not named**, and neither
    is the title of anything in it, unless you set `name_private = true`;
  - a secret is only ever "a secret in uncommitted work": never the file,
    the line or the kind;
  - a waiting agent is only ever "an agent is waiting for you": never what
    the session is about;
  - what Conductor waits for is only ever its kind, such as "Conductor is
    waiting for you": never the mission, its project or what it asks;
  - nothing from a file, a comment, a prompt or a session is ever part of a
    message.

## Set it up

### 1. Make a bot

In Telegram, write to **@BotFather**, send `/newbot` and follow it. It gives
you the bot's token, which looks like `123456789:AAF…`. Treat it like a
password.

Then open your new bot and send it any message. A bot cannot write to you
before you have written to it.

### 2. Find the number of your chat

repo-pulse never asks Telegram for updates, so you look this up once
yourself. With the token in a variable of the shell you have open:

```powershell
(Invoke-RestMethod "https://api.telegram.org/bot$env:REPO_PULSE_TELEGRAM_TOKEN/getUpdates").result.message.chat.id
```

```sh
curl -s "https://api.telegram.org/bot$REPO_PULSE_TELEGRAM_TOKEN/getUpdates"
```

The number under `chat` → `id` is the one. For a chat with you alone it is
your own Telegram id; for a group it starts with a minus.

### 3. Give repo-pulse the token and the chat

Either as environment variables:

| Variable                    | Holds                    |
| --------------------------- | ------------------------ |
| `REPO_PULSE_TELEGRAM_TOKEN` | the bot's token          |
| `REPO_PULSE_TELEGRAM_CHAT`  | the number of the chat   |

or, better, in the credential store of your system. Each of these commands
asks for the value, so it does not end up in the history of your shell,
and replaces a value that is stored already. Run each twice: once for
`telegram-token`, once for `telegram-chat`.

**Windows** (Credential Manager):

```powershell
cmdkey /generic:repo-pulse:telegram-token /user:repo-pulse /pass
```

```powershell
cmdkey /generic:repo-pulse:telegram-chat /user:repo-pulse /pass
```

**macOS** (Keychain):

```sh
security add-generic-password -U -s repo-pulse -a telegram-token -w
security add-generic-password -U -s repo-pulse -a telegram-chat -w
```

**Linux** (Secret Service, with `secret-tool` from libsecret):

```sh
secret-tool store --label="repo-pulse Telegram token" service repo-pulse account telegram-token
secret-tool store --label="repo-pulse Telegram chat" service repo-pulse account telegram-chat
```

A value in the environment wins over the one in the store. repo-pulse reads
the store with the system's own tools (`CredRead` through PowerShell,
`security`, `secret-tool`) and never writes to it.

### 4. Try it

```sh
repo-pulse telegram test
```

This sends one line to the chat and says whether Telegram took it. It works
whether or not Telegram is turned on in the configuration.

### 5. Turn it on

In `config.toml`:

```toml
[telegram]
enabled = true
```

and restart repo-pulse. The settings page shows how Telegram stands: on,
token not found, not accepted, or not reached.

## Settings

Everything under `[telegram]`. Times are on the clock of the machine
repo-pulse runs on.

| Setting            | Default   | What it does                                                        |
| ------------------ | --------- | ------------------------------------------------------------------- |
| `enabled`          | `false`   | Nothing is sent until this is `true`                                |
| `digest`           | `true`    | The morning digest                                                  |
| `digest_time`      | `"08:00"` | When it is sent. If the machine is off then, it is sent when it comes on, up to four hours later |
| `alert_secrets`    | `false`   | Write at once when preflight finds a secret in uncommitted work     |
| `alert_failing_ci` | `false`   | Write at once when CI fails on a pull request or a default branch of yours |
| `alert_agents`     | `false`   | Write at once when an agent, or Conductor, waits for you            |
| `weekly_review`    | `false`   | The weekly review, on Sunday                                        |
| `weekly_time`      | `"18:00"` | When on Sunday                                                      |
| `name_private`     | `false`   | Name repositories that are not public, and what is in them          |

## What the messages look like

Every name here is invented.

The morning digest:

```text
repo-pulse · Monday 9 March

9 things need you, 2 of them now.

Can't wait
• A secret in uncommitted work · rowan-vale/tinycron
• An agent is waiting for you · a private repository

CI failing
• Checks are failing on a pull request of yours · a private repository
• CI is failing on the default branch · rowan-vale/tinycron

Unpushed work at risk
• Commits that are only on one machine · a private repository

Also: 2 reviews requested, 1 comment to answer, 1 stale pull request.
```

An alert:

```text
repo-pulse · needs you now
• An agent is waiting for you · rowan-vale/tinycron
```

The weekly review:

```text
repo-pulse · your week, 9–15 March

2 pull requests merged, 1 review given, 14 commits in 3 projects and 6.3 agent hours.

Worked on
• rowan-vale/tinycron: 4 commits, 1 merged
• 2 private repositories: 10 commits, 6.3 h of agents

Merged
• Sandbox the template loader · rowan-vale/tinycron
… and 1 more

To take into next week: 2 at risk, 1 stale.
Active in 43 of the last 53 weeks.
```

## When is something an alert?

- Only the kinds you turned on.
- Only what **began** to need you since repo-pulse last looked. What was
  already there when alerts were turned on is not news; it is in the next
  digest.
- Not what you snoozed or dismissed on the page.
- Not what went away and came back within six hours: failing CI that
  flickers writes to you once.
- An agent that waits again, after you answered it, is news again.

## If it does not arrive

- `repo-pulse telegram test` says which it is: no token or chat found, not
  accepted by Telegram, or Telegram not reached.
- "Not accepted": the token is wrong, or you have not written to the bot
  yet, or the number of the chat is wrong.
- repo-pulse runs on your machine. When the machine is off or asleep,
  nothing is sent; the digest goes out when it wakes, if that is within
  four hours of its time.
