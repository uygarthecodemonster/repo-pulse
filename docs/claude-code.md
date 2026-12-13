# repo-pulse and Claude Code

repo-pulse works with Claude Code in four ways. Each can be used without the others.

| What                | How it is turned on                   | What it gives                                                    |
| ------------------- | ------------------------------------- | ---------------------------------------------------------------- |
| Agent activity      | On by default (`claude.enabled`)      | The Agents view: sessions, hours, likely agent-made commits      |
| Live events         | `repo-pulse claude install-hooks`     | "Waiting for you" the moment a session stops to ask              |
| MCP server          | `claude mcp add repo-pulse -- repo-pulse mcp` | Any Claude session can ask repo-pulse about your repositories |
| Status line         | One entry in Claude Code's settings   | Health, branch, CI and "needs you" under every session           |

## Agent activity

repo-pulse reads the session transcripts Claude Code keeps on this machine, under
`~/.claude/projects/`, one folder per working directory. It follows `CLAUDE_CONFIG_DIR` when that
is set, and `claude.dir` in the configuration when you name another folder.

### What is read, and what is not

Only metadata is taken from a transcript:

- the session's id, its working directories and its git branch
- when it started, when it was last active, and the stretches in which it was active
- how many prompts it got, and how often it called each tool, by the tool's name
- token counts, when the transcript has them
- the times at which it ran `git commit`, found from the tool's name and the command, which is
  looked at and not kept

Never stored, shown or sent anywhere: prompts, answers, file contents, and what a tool was given
or what it returned.

A session's title is the one exception, and it is off by default. Set `claude.titles = true` to
show the short title Claude Code gives a session.

### Settings

```toml
[claude]
enabled = true     # false stops reading sessions; the Agents view keeps Conductor's teams
dir = "~/.claude"  # where Claude Code keeps its data
titles = false     # show session titles
```

### What a session's state means

| State           | How repo-pulse knows                                                          |
| --------------- | ----------------------------------------------------------------------------- |
| Waiting for you | A hook said so. Without the hooks no session is ever shown as waiting.        |
| Working         | It wrote to its transcript, or a hook reported a command, in the last minutes |
| Done            | Its last turn ended, or a hook said it stopped                                |
| Failed          | Its last request to the model failed and nothing came after                   |
| Unknown         | It went quiet in the middle of its work                                       |

Silence is never read as "done". A session that went quiet may be waiting for a permission,
running something long, or gone, and the transcript cannot tell which. Install the hooks to know.

### Likely agent-made commits

A commit of yours is marked as likely agent-made when a session in the same repository ran
`git commit` just before it, or was active when it was made. It is an estimate and is labelled as
one: you can commit by hand while an agent works next to you. Only commits on default branches are
counted, as in every count of commits in repo-pulse.

### Limitations

- The transcript format is not a public interface and can change with any Claude Code release.
  The reader skips what it does not know. A file it cannot make sense of is left out, and the
  Agents view says how many files that is, instead of failing.
- Claude Code deletes old transcripts (after 30 days unless you changed that). repo-pulse keeps
  the metadata it already read for about a year, so the weekly charts reach further back than the
  files do.
- Transcripts of subagents are not read. Their tool calls are missing from the counts.
- Prompts that a program put into the session can count as prompts of yours.

## Live events through hooks

```
repo-pulse claude install-hooks
repo-pulse claude uninstall-hooks
```

`install-hooks` adds four hooks to `~/.claude/settings.json`: `SessionStart`, `Stop`,
`PostToolUse` for shell commands, and `Notification`. It writes a backup first
(`settings.json.before-repo-pulse`) and leaves every hook you already have as it is.
`uninstall-hooks` takes repo-pulse's hooks out again; when nothing else changed in between, the
file is restored byte for byte.

Each hook runs a small program that sends one event to the local server and ends:

- It sends the session's id, its folder and one word: started, active, waiting or stopped.
  Nothing from the conversation.
- In a session that Conductor started, it also sends Conductor's marks from the session's
  environment: the mission, the agent, its parent, its depth, its short name and the project.
  That is how a team's sessions are grouped under their mission; see
  [conductor.md](conductor.md).
- It gives up after 300 ms and is stopped after 800 ms at the latest. It is registered as
  asynchronous, so Claude Code does not wait for it.
- It always ends with success and prints nothing, whether or not repo-pulse is running.

The port is written into the hooks when they are installed. Run `install-hooks` again after you
change `port`. The hooks use the `args` and `async` settings of a hook, which need a recent
Claude Code.

## MCP server

`repo-pulse mcp` is a stdio MCP server. Its tools are read-only and answer from the local cache,
so they are fast and never call GitHub. The dashboard does not have to be running, but the data is
only as fresh as its last sync; every answer says when that was.

Claude Code:

```
claude mcp add repo-pulse -- repo-pulse mcp
```

Claude desktop app, in `claude_desktop_config.json` (Settings, Developer, Edit Config):

```json
{
  "mcpServers": {
    "repo-pulse": { "command": "repo-pulse", "args": ["mcp"] }
  }
}
```

| Tool              | What it answers                                                             |
| ----------------- | --------------------------------------------------------------------------- |
| `needs_you`       | Everything waiting for you, most urgent first, each with its next step      |
| `list_repos`      | The repositories, with filters: needs you, failing CI, cloned, local changes, unpushed |
| `repo_status`     | One repository in full: health, needs, clones, open pull requests, agents   |
| `unpushed_work`   | Commits and branches that exist only on this machine                        |
| `ci_failures`     | Failing checks on your pull requests and on your default branches           |
| `open_prs`        | Open pull requests that involve you, by role                                |
| `recent_activity` | What happened lately, with links                                            |
| `agent_activity`  | Sessions, which are waiting or working, hours and likely agent-made commits |
| `preflight_findings` | What git-preflight found in uncommitted work: secrets first, never their value |
| `weekly_summary`  | Your week in numbers, and what was finished                                 |

## Status line

`repo-pulse statusline` prints one line about the repository of the folder Claude Code works in:

```
tidewater/harbor-api · health 82 · feat/idempotency-keys ↑2 · CI failing · 2 need you here, 9 elsewhere
```

Add it to `~/.claude/settings.json`:

```json
{
  "statusLine": { "type": "command", "command": "repo-pulse statusline" }
}
```

It reads only the cache and takes about 150 ms. In a folder that is no known repository it says
how much needs you in all. It always ends with success: when repo-pulse has not run yet, it says
so in the line. `NO_COLOR` or `--no-color` turns the colours off.
