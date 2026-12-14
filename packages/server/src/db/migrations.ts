/**
 * The schema, as an ordered list of changes. A migration is never edited
 * after it has shipped: a change to the schema is a new entry at the end.
 */
export interface Migration {
  /** Counts up from 1 without gaps. */
  version: number;
  name: string;
  sql: string;
}

export const MIGRATIONS: readonly Migration[] = [
  {
    version: 1,
    name: 'repositories, sync state and handled items',
    sql: `
      -- One row per repository: a GitHub repository, or a local one with no remote.
      -- The id is the lower-cased "owner/name", or "local:" and the folder's path.
      CREATE TABLE repos (
        id             TEXT PRIMARY KEY,
        owner          TEXT,
        name           TEXT NOT NULL,
        url            TEXT,
        description    TEXT,
        visibility     TEXT CHECK (visibility IN ('public', 'private', 'internal')),
        relation       TEXT NOT NULL CHECK (relation IN ('owner', 'collaborator', 'organization', 'local')),
        is_fork        INTEGER NOT NULL DEFAULT 0,
        upstream       TEXT,
        is_archived    INTEGER NOT NULL DEFAULT 0,
        default_branch TEXT,
        language       TEXT,
        stars          INTEGER NOT NULL DEFAULT 0,
        forks          INTEGER NOT NULL DEFAULT 0,
        pushed_at      TEXT,
        synced_at      TEXT NOT NULL
      ) STRICT;

      -- What the sync remembers between runs: cursors, ETags, the rate-limit
      -- budget and when each kind of data was last fetched. Never a token.
      CREATE TABLE sync_state (
        key        TEXT PRIMARY KEY,
        value      TEXT NOT NULL,
        updated_at TEXT NOT NULL
      ) STRICT;

      -- What the user did with something that needed them. This is the only
      -- data here that cannot be fetched again, so nothing else may delete it.
      CREATE TABLE item_state (
        item_id    TEXT PRIMARY KEY,
        state      TEXT NOT NULL CHECK (state IN ('snoozed', 'dismissed')),
        until      TEXT,
        created_at TEXT NOT NULL
      ) STRICT;
    `,
  },
  {
    version: 2,
    name: 'local clones',
    sql: `
      -- One row per working tree found on this machine. Counts and names
      -- only: no file name, no remote address.
      CREATE TABLE clones (
        path              TEXT PRIMARY KEY,
        name              TEXT NOT NULL,
        -- Not a foreign key: a clone is often seen before its repository is synced.
        repo_id           TEXT,
        has_remote        INTEGER NOT NULL,
        branch            TEXT,
        upstream          TEXT,
        ahead             INTEGER,
        behind            INTEGER,
        changed           INTEGER NOT NULL,
        staged            INTEGER NOT NULL,
        conflicted        INTEGER NOT NULL,
        untracked         INTEGER NOT NULL,
        stashes           INTEGER NOT NULL,
        unpushed_branches TEXT NOT NULL,
        last_commit_at    TEXT,
        scanned_at        TEXT NOT NULL,
        -- When this state was first seen, which git itself does not record.
        dirty_since       TEXT,
        unpushed_since    TEXT
      ) STRICT;

      CREATE INDEX clones_by_repo ON clones (repo_id);
    `,
  },
  {
    version: 3,
    name: 'open pull request and issue counts on repositories',
    sql: `
      ALTER TABLE repos ADD COLUMN open_prs INTEGER NOT NULL DEFAULT 0;
      ALTER TABLE repos ADD COLUMN open_issues INTEGER NOT NULL DEFAULT 0;
    `,
  },
  {
    version: 4,
    name: 'pull requests and issues',
    sql: `
      -- Pull requests and issues that involve the user. The columns are what
      -- the cache filters and sorts by; the rest is kept whole as JSON.
      CREATE TABLE work_items (
        id         TEXT PRIMARY KEY,
        kind       TEXT NOT NULL CHECK (kind IN ('pr', 'issue')),
        repo       TEXT NOT NULL,
        number     INTEGER NOT NULL,
        state      TEXT NOT NULL CHECK (state IN ('open', 'merged', 'closed')),
        updated_at TEXT NOT NULL,
        closed_at  TEXT,
        data       TEXT NOT NULL
      ) STRICT;

      CREATE INDEX work_items_by_state ON work_items (kind, state);
      CREATE INDEX work_items_by_repo ON work_items (repo);
    `,
  },
  {
    version: 5,
    name: 'workflow runs',
    sql: `
      CREATE TABLE ci_runs (
        id         INTEGER PRIMARY KEY,
        repo       TEXT NOT NULL,
        state      TEXT NOT NULL CHECK (state IN ('failing', 'running', 'passing', 'none')),
        started_at TEXT NOT NULL,
        data       TEXT NOT NULL
      ) STRICT;

      CREATE INDEX ci_runs_by_repo ON ci_runs (repo, started_at);
    `,
  },
  {
    version: 6,
    name: 'commits by the user',
    sql: `
      -- Numbers only: no commit message and no file name is stored.
      CREATE TABLE commits (
        repo      TEXT NOT NULL,
        oid       TEXT NOT NULL,
        at        TEXT NOT NULL,
        additions INTEGER NOT NULL,
        deletions INTEGER NOT NULL,
        PRIMARY KEY (repo, oid)
      ) STRICT, WITHOUT ROWID;

      CREATE INDEX commits_by_time ON commits (at);
    `,
  },
  {
    version: 7,
    name: 'activity events',
    sql: `
      CREATE TABLE events (
        id   TEXT PRIMARY KEY,
        repo TEXT NOT NULL,
        at   TEXT NOT NULL,
        data TEXT NOT NULL
      ) STRICT;

      CREATE INDEX events_by_time ON events (at);
    `,
  },
  {
    version: 8,
    name: 'the log of what needed the user',
    sql: `
      -- When each thing began to need the user and when it stopped. This is
      -- how a cleared problem can be shown as done, and how a new one is
      -- told from one that was already known.
      CREATE TABLE need_log (
        id         TEXT PRIMARY KEY,
        kind       TEXT NOT NULL,
        repo       TEXT NOT NULL,
        title      TEXT NOT NULL,
        seen_at    TEXT NOT NULL,
        cleared_at TEXT
      ) STRICT;

      CREATE INDEX need_log_by_cleared ON need_log (cleared_at);
    `,
  },
  {
    version: 9,
    name: 'agent sessions',
    sql: `
      -- One row per transcript file of a coding agent. The tally holds
      -- numbers, tool names, times and folders, and nothing that a person
      -- or an agent wrote. size, modified_ms and read_to say how far the
      -- file has been read, so that only what is added is read again.
      CREATE TABLE agent_sessions (
        file        TEXT PRIMARY KEY,
        id          TEXT NOT NULL,
        size        INTEGER NOT NULL,
        modified_ms INTEGER NOT NULL,
        read_to     INTEGER NOT NULL,
        with_titles INTEGER NOT NULL,
        last_at     TEXT,
        tally       TEXT NOT NULL
      ) STRICT;

      CREATE INDEX agent_sessions_by_time ON agent_sessions (last_at);
    `,
  },
  {
    version: 10,
    name: 'what hooks last said about a session',
    sql: `
      -- The latest event a hook sent for each session: which kind, when,
      -- and in which folder. It is how a session that waits for the user
      -- is known at once, and by the commands that only read the cache.
      CREATE TABLE agent_live (
        session TEXT PRIMARY KEY,
        event   TEXT NOT NULL CHECK (event IN ('started', 'active', 'waiting', 'stopped')),
        at      TEXT NOT NULL,
        cwd     TEXT
      ) STRICT;
    `,
  },
  {
    version: 11,
    name: 'what preflight found in uncommitted work',
    sql: `
      -- The latest check of each clone that has uncommitted changes:
      -- the fingerprint of the changes that were checked, so that the same
      -- changes are not checked twice, and the findings as JSON. A finding
      -- holds a rule, a file, a line and a message, never the line itself.
      CREATE TABLE preflight_checks (
        clone      TEXT PRIMARY KEY,
        state_key  TEXT NOT NULL,
        checked_at TEXT NOT NULL,
        ok         INTEGER NOT NULL,
        findings   TEXT NOT NULL
      ) STRICT;
    `,
  },
  {
    version: 12,
    name: 'what Conductor said',
    sql: `
      -- Conductor's missions as its status API last gave them. data holds
      -- the mission as JSON: ids, names, states, numbers, times and links,
      -- every text cleaned on the way in, never anything an agent wrote.
      -- gone is 1 for a mission that was still open when Conductor stopped
      -- listing it, so it is no longer taken as under way.
      CREATE TABLE conductor_missions (
        id         TEXT PRIMARY KEY,
        repo       TEXT NOT NULL,
        state      TEXT NOT NULL,
        started_at TEXT NOT NULL,
        ended_at   TEXT,
        gone       INTEGER NOT NULL DEFAULT 0,
        data       TEXT NOT NULL,
        read_at    TEXT NOT NULL
      ) STRICT;

      CREATE INDEX conductor_missions_by_end ON conductor_missions (ended_at);

      -- The last known team of each mission, from the status API or, while
      -- Conductor is not running, from its swarm manifest. read_at is when
      -- it was read, or the manifest's time.
      CREATE TABLE conductor_trees (
        mission TEXT PRIMARY KEY,
        source  TEXT NOT NULL CHECK (source IN ('conductor', 'manifest')),
        data    TEXT NOT NULL,
        read_at TEXT NOT NULL
      ) STRICT;

      -- What waits for the operator, as the last read of it said. It is
      -- answered in Conductor, never here.
      CREATE TABLE conductor_attention (
        id      TEXT PRIMARY KEY,
        mission TEXT NOT NULL,
        repo    TEXT NOT NULL,
        data    TEXT NOT NULL,
        read_at TEXT NOT NULL
      ) STRICT;
    `,
  },
  {
    version: 13,
    name: 'which Conductor team a session works for',
    sql: `
      -- Conductor's marks on a session: the mission, the agent and its
      -- place in the team, from the hook (source 'hook', the latest valid
      -- marks win) or, for a session no hook marked, from the worktree it
      -- works in (source 'folder', with no agent id or parent). slug is the
      -- project's short name the worktree's path gives. Ids, names and
      -- numbers only.
      CREATE TABLE agent_marks (
        session TEXT PRIMARY KEY,
        source  TEXT NOT NULL CHECK (source IN ('hook', 'folder')),
        mission TEXT NOT NULL,
        agent   TEXT,
        parent  TEXT,
        depth   INTEGER,
        name    TEXT,
        project TEXT,
        slug    TEXT,
        at      TEXT NOT NULL
      ) STRICT;

      CREATE INDEX agent_marks_by_mission ON agent_marks (mission, at);
    `,
  },
  {
    version: 14,
    name: 'projects the user set aside',
    sql: `
      -- A project the user set aside, by its id, with the reason in their
      -- own words. until is the last day of the break on the user's
      -- calendar (YYYY-MM-DD). With ends_on_activity 1, the break also ends
      -- when the user works on the project after since, when they set it.
      CREATE TABLE project_pauses (
        repo             TEXT PRIMARY KEY,
        reason           TEXT NOT NULL,
        until            TEXT NOT NULL,
        ends_on_activity INTEGER NOT NULL,
        since            TEXT NOT NULL
      ) STRICT;
    `,
  },
  {
    version: 15,
    name: "when a clone's own identity last committed",
    sql: `
      -- When the clone's own git identity last authored a commit on any
      -- branch, so that work pushed to a branch counts as the user's. The
      -- time only: never the address it was matched by. Null until the
      -- next scan reads it.
      ALTER TABLE clones ADD COLUMN own_commit_at TEXT;
    `,
  },
  {
    version: 16,
    name: 'whether the user committed a commit themselves',
    sql: `
      -- 1 when the user also committed the commit, 0 when someone else did,
      -- as when they squash or rebase merge the user's pull request on
      -- GitHub. A break that ends when the user works on a project again
      -- counts only the first. Commits stored before were all counted
      -- so, and keep counting so: a break they would have ended is over.
      ALTER TABLE commits ADD COLUMN committed_by_user INTEGER NOT NULL DEFAULT 1;
    `,
  },
  {
    version: 17,
    name: 'what Coppicer said, under its new name',
    sql: `
      -- Conductor is now called Coppicer, and its part of the cache moves
      -- to tables of that name, with the same columns and indexes. Every
      -- row comes along: finished missions in Done and in the weekly review
      -- are read from here, and Coppicer may not list them again. A tree
      -- from the status API said 'conductor' and now says 'coppicer'.
      CREATE TABLE coppicer_missions (
        id         TEXT PRIMARY KEY,
        repo       TEXT NOT NULL,
        state      TEXT NOT NULL,
        started_at TEXT NOT NULL,
        ended_at   TEXT,
        gone       INTEGER NOT NULL DEFAULT 0,
        data       TEXT NOT NULL,
        read_at    TEXT NOT NULL
      ) STRICT;

      CREATE INDEX coppicer_missions_by_end ON coppicer_missions (ended_at);

      INSERT INTO coppicer_missions (id, repo, state, started_at, ended_at, gone, data, read_at)
        SELECT id, repo, state, started_at, ended_at, gone, data, read_at FROM conductor_missions;

      CREATE TABLE coppicer_trees (
        mission TEXT PRIMARY KEY,
        source  TEXT NOT NULL CHECK (source IN ('coppicer', 'manifest')),
        data    TEXT NOT NULL,
        read_at TEXT NOT NULL
      ) STRICT;

      INSERT INTO coppicer_trees (mission, source, data, read_at)
        SELECT mission, CASE source WHEN 'conductor' THEN 'coppicer' ELSE source END, data, read_at
        FROM conductor_trees;

      CREATE TABLE coppicer_attention (
        id      TEXT PRIMARY KEY,
        mission TEXT NOT NULL,
        repo    TEXT NOT NULL,
        data    TEXT NOT NULL,
        read_at TEXT NOT NULL
      ) STRICT;

      INSERT INTO coppicer_attention (id, mission, repo, data, read_at)
        SELECT id, mission, repo, data, read_at FROM conductor_attention;

      DROP TABLE conductor_missions;
      DROP TABLE conductor_trees;
      DROP TABLE conductor_attention;

      -- What the sync task left of how it stands with Coppicer moves to
      -- keys of the new name too, so nothing reads as unknown until the
      -- next read.
      UPDATE sync_state SET key = 'coppicer.' || substr(key, 11)
        WHERE substr(key, 1, 10) = 'conductor.';
    `,
  },
  {
    version: 18,
    name: 'the settings view under Coppicer’s name',
    sql: `
      -- The settings the server leaves for the MCP server, rp and the need
      -- log now hold Coppicer's part under "coppicer". A view left under
      -- "conductor" would read as nothing set until the server starts
      -- again, and so lose the neglect settings too. Only the name moves:
      -- the values are the ones the server checked when it wrote them.
      UPDATE sync_state
        SET value = json_set(
          json_remove(value, '$.conductor'),
          '$.coppicer',
          json(json_extract(value, '$.conductor'))
        )
        WHERE key = 'config.view'
          AND CASE WHEN json_valid(value)
            THEN json_type(value, '$.conductor') = 'object' AND json_type(value, '$.coppicer') IS NULL
            ELSE 0
          END;
    `,
  },
];
