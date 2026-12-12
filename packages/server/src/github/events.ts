import type { DatabaseSync } from 'node:sqlite';
import type { FeedEvent, FeedKind } from '@repo-pulse/shared';
import { text, type Row } from '../db/rows.js';

/** The REST path of a repository's newest events. */
export function eventsPath(repo: string): string {
  return `/repos/${repo}/events?per_page=50`;
}

/**
 * An event as GitHub's REST API returns it. GitHub has trimmed these payloads
 * before and says it may again, so nothing inside `payload` is relied on:
 * every field is read as "maybe there".
 */
export interface EventNode {
  id: string;
  type?: string;
  actor?: { login?: string } | null;
  created_at?: string;
  payload?: unknown;
}

type Json = Record<string, unknown>;

const object = (value: unknown, key: string): Json => {
  const inner = typeof value === 'object' && value !== null ? (value as Json)[key] : undefined;
  return typeof inner === 'object' && inner !== null ? (inner as Json) : {};
};
const string = (value: Json, key: string): string | null => {
  const inner = value[key];
  return typeof inner === 'string' && inner !== '' ? inner : null;
};
const integer = (value: Json, key: string): number | null => {
  const inner = value[key];
  return typeof inner === 'number' && Number.isInteger(inner) ? inner : null;
};

const EXCERPT_LENGTH = 140;

/** The first words of a text, as one line. */
function excerpt(body: string | null): string | null {
  if (body === null) return null;
  const line = body.replace(/\s+/g, ' ').trim();
  if (line === '') return null;
  return line.length > EXCERPT_LENGTH ? `${line.slice(0, EXCERPT_LENGTH - 1).trimEnd()}…` : line;
}

const REVIEW_WORDS: Record<string, string> = {
  approved: 'Approved',
  changes_requested: 'Changes requested',
  commented: 'Commented',
  dismissed: 'Dismissed',
};

/** Turns one GitHub event into a feed entry, or null for a kind of event the feed does not show. */
export function mapEvent(node: EventNode, repoId: string): FeedEvent | null {
  if (node.created_at === undefined) return null;
  const repo = repoId.toLowerCase();
  const web = `https://github.com/${repo}`;
  const payload = object({ payload: node.payload }, 'payload');
  const action = string(payload, 'action');
  const base = {
    id: node.id,
    repo,
    actor: node.actor?.login ?? 'ghost',
    at: new Date(node.created_at).toISOString(),
  };
  const entry = (
    kind: FeedKind,
    title: string,
    url: string,
    number: number | null = null,
    detail: string | null = null,
  ): FeedEvent => ({ ...base, kind, title, number, detail, url });

  /** A pull request or an issue inside the payload: its number, title and address. */
  const subject = (key: 'pull_request' | 'issue', segment: 'pull' | 'issues') => {
    const inner = object(payload, key);
    const number = integer(payload, 'number') ?? integer(inner, 'number');
    return {
      number,
      title: string(inner, 'title') ?? '',
      url:
        string(inner, 'html_url') ??
        (number === null ? web : `${web}/${segment}/${String(number)}`),
      merged: inner['merged'] === true,
    };
  };

  switch (node.type) {
    case 'PushEvent': {
      const ref = string(payload, 'ref');
      if (!ref?.startsWith('refs/heads/')) return null;
      const branch = ref.slice('refs/heads/'.length);
      const [before, head] = [string(payload, 'before'), string(payload, 'head')];
      const url =
        before !== null && head !== null
          ? `${web}/compare/${before}...${head}`
          : `${web}/commits/${encodeURIComponent(branch)}`;
      return entry('push', branch, url);
    }
    case 'PullRequestEvent': {
      const pr = subject('pull_request', 'pull');
      if (action === 'opened' || action === 'reopened')
        return entry('pr-opened', pr.title, pr.url, pr.number);
      if (action === 'merged') return entry('pr-merged', pr.title, pr.url, pr.number);
      if (action === 'closed')
        return entry(pr.merged ? 'pr-merged' : 'pr-closed', pr.title, pr.url, pr.number);
      return null;
    }
    case 'IssuesEvent': {
      const issue = subject('issue', 'issues');
      if (action === 'opened' || action === 'reopened')
        return entry('issue-opened', issue.title, issue.url, issue.number);
      if (action === 'closed') return entry('issue-closed', issue.title, issue.url, issue.number);
      return null;
    }
    case 'IssueCommentEvent': {
      if (action !== 'created') return null;
      const issue = subject('issue', 'issues');
      const comment = object(payload, 'comment');
      return entry(
        'comment',
        issue.title,
        string(comment, 'html_url') ?? issue.url,
        issue.number,
        excerpt(string(comment, 'body')),
      );
    }
    case 'PullRequestReviewEvent': {
      const pr = subject('pull_request', 'pull');
      const review = object(payload, 'review');
      const verdict = REVIEW_WORDS[string(review, 'state')?.toLowerCase() ?? ''] ?? null;
      return entry('review', pr.title, string(review, 'html_url') ?? pr.url, pr.number, verdict);
    }
    case 'PullRequestReviewCommentEvent': {
      if (action !== 'created') return null;
      const pr = subject('pull_request', 'pull');
      const comment = object(payload, 'comment');
      return entry(
        'review-comment',
        pr.title,
        string(comment, 'html_url') ?? pr.url,
        pr.number,
        excerpt(string(comment, 'body')),
      );
    }
    case 'ReleaseEvent': {
      if (action !== 'published') return null;
      const release = object(payload, 'release');
      const tag = string(release, 'tag_name');
      const title = string(release, 'name') ?? tag ?? 'Release';
      return entry('release', title, string(release, 'html_url') ?? `${web}/releases`);
    }
    default:
      return null;
  }
}

/** Stores events that are not there yet. Returns how many were new. */
export function saveEvents(db: DatabaseSync, events: readonly FeedEvent[]): number {
  const save = db.prepare('INSERT OR IGNORE INTO events (id, repo, at, data) VALUES (?, ?, ?, ?)');
  let added = 0;
  for (const event of events) {
    added += Number(save.run(event.id, event.repo, event.at, JSON.stringify(event)).changes);
  }
  return added;
}

/** The cached events, newest first. */
export function listEvents(db: DatabaseSync, limit = 500, repo: string | null = null): FeedEvent[] {
  return db
    .prepare(
      'SELECT data FROM events WHERE (? IS NULL OR repo = ?) ORDER BY at DESC, id DESC LIMIT ?',
    )
    .all(repo, repo, limit)
    .map((row: Row) => JSON.parse(text(row, 'data') ?? 'null') as FeedEvent);
}

/** Forgets the events from before a time. */
export function removeEventsBefore(db: DatabaseSync, before: Date): void {
  db.prepare('DELETE FROM events WHERE at < ?').run(before.toISOString());
}
