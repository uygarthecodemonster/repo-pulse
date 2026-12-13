import type {
  Action,
  Mission,
  NeedItem,
  PullRequest,
  Repository,
  TrackedClone,
} from '@repo-pulse/shared';
import { neglectEntry } from '../config/schema.js';
import { quietTask, SEND_A_TEAM, sendTeamLink } from '../conductor/send-a-team.js';
import { activityOf, projectKey, type ActivityKind, type LastActivity } from './last-activity.js';
import { cloneRepoId, editorLink } from './needs.js';

/*
 * Projects the user has left. A project goes quiet without anything
 * failing, so nothing else on the page would ever say so: work left open
 * there (a pull request, a branch on one machine, a team held in
 * Conductor) waits for nobody. It is raised once, gently, when the user's
 * own work there stopped long enough ago, and it is fine to dismiss: it
 * comes back only after they worked there again and left it again.
 *
 * Only the user's own work counts (see last-activity.ts): a bot's pushes
 * or a collaborator's must not keep a forgotten project looking busy.
 * Only projects the user worked on in the last year are watched, or the
 * ones they named in the settings, so a clone of something they once
 * looked at is not nagged about for ever; and never a fork of someone
 * else's repository, or an archived one, which are not theirs to pick up.
 * A named project has no limit here, but its last work has to be known:
 * the cache keeps commits and sessions for a week past the year
 * (`WINDOWS` in sync/tasks.ts), so one quiet for longer is raised only
 * while something kept still dates it, such as an open pull request of
 * the user's, a finished mission or a commit no remote has yet. Raising it without a date
 * would be raising every project named before its commits were synced.
 */

/** How far back the user's own work makes a project watched, in days. */
export const WATCHED_DAYS = 365;

const DAY = 24 * 60 * 60 * 1000;

/** The locale of the words built here, so they are the same on every machine. */
const LOCALE = 'en-GB';

/** What there is to know, besides the repositories, clones and pull requests every need is built from. */
export interface QuietInput {
  /** What the user last did in each project, with Conductor's missions by their progress. */
  activity: ReadonlyMap<string, LastActivity>;
  /** After how many quiet days a project is raised, overall and per project (`neglect` in the settings). */
  neglect: { quietDays: number; projects: readonly string[] };
  /** Conductor's unfinished missions, while it is on: work left open too. */
  missions: readonly Pick<Mission, 'repo'>[];
  /** Conductor's address, or '' when it is off; Send a team is offered only when it is on. */
  conductorUrl: string;
  /** The user's time zone, for the day of their last work. */
  timeZone: string;
}

export interface QuietContext extends QuietInput {
  viewer: string | null;
  repos: readonly Repository[];
  clones: readonly TrackedClone[];
  /** The open pull requests: the user's own there are work left open. */
  pullRequests: readonly PullRequest[];
  now: Date;
}

const plural = (count: number, one: string, many = `${one}s`) =>
  `${String(count)} ${count === 1 ? one : many}`;

/** How long a project has been quiet, roughly: "16 days", "4 weeks", "5 months", "2 years". */
export function quietFor(ms: number): string {
  const days = Math.max(0, Math.floor(ms / DAY));
  if (days < 14) return plural(days, 'day');
  if (days < 63) return plural(Math.floor(days / 7), 'week');
  if (days < 730) return plural(Math.floor(days / 30), 'month');
  return plural(Math.floor(days / 365), 'year');
}

/** What the user last did, as the evidence names it. */
const WHAT: Record<ActivityKind, string> = {
  commit: 'a commit',
  session: 'an agent session',
  mission: 'a mission',
  'pull-request': 'a pull request',
};

/** A day as the evidence names it: "12 Nov", with the year when it is not this one. */
function dayWords(at: string, now: Date, timeZone: string): string {
  const year = (date: Date) =>
    new Intl.DateTimeFormat(LOCALE, { year: 'numeric', timeZone }).format(date);
  const date = new Date(at);
  return new Intl.DateTimeFormat(LOCALE, {
    day: 'numeric',
    month: 'short',
    ...(year(date) === year(now) ? {} : { year: 'numeric' }),
    timeZone,
  }).format(date);
}

/**
 * Whether a repository is a fork of someone else's. Its changes belong
 * upstream, and leaving it is no loss. Without knowing who the user is,
 * every fork is taken to be one.
 */
function othersFork(repo: Repository, viewer: string | null): boolean {
  if (!repo.isFork) return false;
  const owner = repo.upstream?.split('/')[0]?.toLowerCase() ?? null;
  return owner === null || owner !== viewer?.toLowerCase();
}

/** One project as the fleet has it: a repository, or a clone with none the cache knows. */
interface Project {
  id: string;
  name: string;
  repo: Repository | null;
  clones: TrackedClone[];
}

function projectsOf(repos: readonly Repository[], clones: readonly TrackedClone[]): Project[] {
  const byId = new Map<string, Project>(
    repos.map((repo) => [repo.id, { id: repo.id, name: repo.name, repo, clones: [] }]),
  );
  for (const clone of clones) {
    const id = cloneRepoId(clone);
    const known = byId.get(id);
    if (known === undefined) byId.set(id, { id, name: clone.name, repo: null, clones: [clone] });
    else known.clones.push(clone);
  }
  return [...byId.values()];
}

/** The days each project named in the settings is given, by its key. */
function namedDays(projects: readonly string[]): Map<string, number> {
  const days = new Map<string, number>();
  for (const text of projects) {
    const entry = neglectEntry(text);
    if (entry !== null) days.set(projectKey(entry.project), entry.days);
  }
  return days;
}

/** What the user left open in a project, in words: "2 pull requests, uncommitted work". */
function leftOpen(project: Project, key: string, input: QuietContext): string[] {
  const here = (repo: string) => projectKey(repo) === key;
  const pullRequests = input.pullRequests.filter(
    (pr) => pr.state === 'open' && pr.involvement.mine && here(pr.repo),
  ).length;
  const unpushed = project.clones.some(
    (clone) => (clone.ahead ?? 0) > 0 || clone.unpushedBranches.length > 0,
  );
  const uncommitted = project.clones.some((clone) => clone.changed + clone.untracked > 0);
  const missions = input.missions.filter((mission) => here(mission.repo)).length;
  return [
    pullRequests === 0
      ? null
      : pullRequests === 1
        ? 'a pull request'
        : plural(pullRequests, 'pull request'),
    unpushed ? 'unpushed commits' : null,
    uncommitted ? 'uncommitted work' : null,
    missions === 0
      ? null
      : missions === 1
        ? 'an unfinished mission'
        : plural(missions, 'unfinished mission'),
  ].filter((part) => part !== null);
}

/**
 * The projects the user's own work stopped in long enough ago, one need
 * each, unranked. A project is raised when it is watched (their own work
 * there in the last {@link WATCHED_DAYS} days, or a number of days for it
 * in the settings), is neither archived nor a fork of someone else's, and
 * the user's last work there is at least its number of quiet days old,
 * however long ago that is, as long as the cache still holds it. Since
 * when is that last work, so a dismiss holds until they work there again.
 * A project set aside is left out where needs are shown, with all of its
 * needs but those that cannot wait.
 */
export function quietNeeds(input: QuietContext): NeedItem[] {
  const named = namedDays(input.neglect.projects);
  const needs: NeedItem[] = [];
  for (const project of projectsOf(input.repos, input.clones)) {
    const key = projectKey(project.id);
    const listed = named.get(key);
    const days = listed ?? input.neglect.quietDays;
    if (days <= 0) continue;
    const { repo } = project;
    if (repo !== null && (repo.isArchived || othersFork(repo, input.viewer))) continue;
    // A clone of a repository the cache does not know is someone else's, unless the user named it.
    if (repo === null && !project.id.startsWith('local:') && listed === undefined) continue;
    const last = activityOf(input.activity, project.id);
    if (last === null) continue;
    const quiet = input.now.getTime() - Date.parse(last.at);
    if (listed === undefined && quiet > WATCHED_DAYS * DAY) continue;
    if (quiet < days * DAY) continue;
    needs.push(...quietNeed(project, key, last, quietFor(quiet), input));
  }
  return needs;
}

function quietNeed(
  project: Project,
  key: string,
  last: LastActivity,
  quiet: string,
  input: QuietContext,
): NeedItem[] {
  const id = `project-quiet:${project.id}`;
  const team = sendTeamLink(
    input.conductorUrl,
    input.repos,
    project.id,
    quietTask(project.name, quiet),
    id,
  );
  const [clone] = project.clones;
  const actions: Action[] = [
    ...(team === null ? [] : [{ label: SEND_A_TEAM, method: 'link' as const, target: team }]),
    ...(clone === undefined
      ? []
      : [{ label: 'Open in editor', method: 'editor' as const, target: editorLink(clone.path) }]),
    ...(project.repo === null
      ? []
      : [{ label: 'Open on GitHub', method: 'link' as const, target: project.repo.url }]),
  ];
  const [primary, ...more] = actions;
  // Every project is a repository or a clone, so there is always an action.
  if (primary === undefined) return [];
  const open = leftOpen(project, key, input);
  return [
    {
      id,
      kind: 'project-quiet',
      urgency: 'later',
      repo: project.id,
      title: `${project.name} has been quiet for ${quiet}`,
      evidence: [
        `Last: ${WHAT[last.what]} on ${dayWords(last.at, input.now, input.timeZone)}.`,
        open.length === 0 ? null : `Left open: ${open.join(', ')}.`,
      ]
        .filter((part) => part !== null)
        .join(' '),
      risk: `Quiet is fine when it is on purpose: set it aside.${team === null ? '' : ' Or send a team.'}`,
      since: last.at,
      primary,
      more,
    },
  ];
}
