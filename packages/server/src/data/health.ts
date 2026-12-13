import type {
  CiRun,
  Health,
  HealthGrade,
  HealthReason,
  HealthSignal,
  PullRequest,
  Repository,
  TrackedClone,
} from '@repo-pulse/shared';
import { failingWorkflows, THRESHOLDS } from './needs.js';

export interface HealthInput {
  /** Null for a local clone with no repository on GitHub. */
  repo: Repository | null;
  /** The clones of this repository on this machine. */
  clones: readonly TrackedClone[];
  /** The open pull requests in this repository that involve the user. */
  pullRequests: readonly PullRequest[];
  /** This repository's runs, newest first. */
  runs: readonly CiRun[];
  /** How many secrets preflight found in uncommitted work here. */
  secrets?: number;
  /** True when the user set it aside: then being quiet is what they chose, and is not scored. */
  aside?: boolean;
  now: Date;
}

/**
 * What each problem takes off a score of 100. The numbers are a judgement,
 * written down in one place so that they can be read, argued with and
 * changed: a secret outweighs everything, a red default branch is the
 * largest ordinary problem, and being quiet costs the least.
 */
export const HEALTH_RULES = {
  secret: -40,
  ciFailing: -30,
  conflict: { each: -10, most: -20 },
  checksFailing: { each: -10, most: -20 },
  stalePr: { each: -5, most: -15 },
  uncommitted: { points: -10, oldDays: 14, oldPoints: -20 },
  unpushed: { points: -10, oldDays: 7, oldPoints: -20 },
  quiet: [
    { days: 365, points: -15 },
    { days: 180, points: -10 },
    { days: 90, points: -5 },
  ],
  grades: { good: 80, fair: 50 },
} as const;

const DAY = 24 * 60 * 60 * 1000;
const plural = (count: number, word: string) => `${String(count)} ${word}${count === 1 ? '' : 's'}`;

/**
 * Scores one repository from signals a person can check: CI on the default
 * branch, the user's pull requests with conflicts, failing checks or no
 * activity, uncommitted and unpushed work that has grown old, and how long
 * the repository has been quiet. Every deduction is returned as a reason.
 */
export function scoreHealth({
  repo,
  clones,
  pullRequests,
  runs,
  secrets = 0,
  aside = false,
  now,
}: HealthInput): Health {
  const reasons: HealthReason[] = [];
  const add = (signal: HealthSignal, points: number, text: string) => {
    reasons.push({ signal, points, text });
  };
  const days = (since: string | null) =>
    since === null ? 0 : Math.floor((now.getTime() - Date.parse(since)) / DAY);

  if (secrets > 0)
    add('secret', HEALTH_RULES.secret, `${plural(secrets, 'secret')} in uncommitted work`);

  const branch = repo?.defaultBranch ?? null;
  if (repo !== null && branch !== null) {
    const finished = runs.some(
      (run) => run.branch === branch && (run.state === 'passing' || run.state === 'failing'),
    );
    if (failingWorkflows(runs, repo.id, branch).length > 0)
      add('ci', HEALTH_RULES.ciFailing, `CI failing on ${branch}`);
    else if (finished) add('ci', 0, `CI passing on ${branch}`);
  }

  const open = pullRequests.filter(
    (pr) => pr.state === 'open' && pr.involvement.mine && !pr.isDraft,
  );
  const counted = (
    signal: HealthSignal,
    count: number,
    rule: { each: number; most: number },
    text: string,
  ) => {
    if (count > 0) add(signal, Math.max(rule.most, count * rule.each), text);
  };
  const conflicting = open.filter((pr) => pr.mergeable === 'conflicting').length;
  counted(
    'conflicts',
    conflicting,
    HEALTH_RULES.conflict,
    `${plural(conflicting, 'pull request')} with conflicts`,
  );
  const merging = clones.filter((clone) => clone.conflicted > 0).length;
  if (merging > 0)
    add('conflicts', HEALTH_RULES.conflict.each, 'A merge stopped half-way in the working tree');
  const failing = open.filter((pr) => pr.checks === 'failing').length;
  counted(
    'checks',
    failing,
    HEALTH_RULES.checksFailing,
    `${plural(failing, 'pull request')} with failing checks`,
  );
  const stale = open.filter((pr) => days(pr.updatedAt) >= THRESHOLDS.stalePrDays).length;
  counted(
    'stale-prs',
    stale,
    HEALTH_RULES.stalePr,
    `${plural(stale, 'pull request')} with no activity for ${String(THRESHOLDS.stalePrDays)} days or more`,
  );

  const dirtyFor = Math.max(0, ...clones.map((clone) => days(clone.dirtySince)));
  if (dirtyFor >= THRESHOLDS.uncommittedDays) {
    const rule = HEALTH_RULES.uncommitted;
    add(
      'uncommitted',
      dirtyFor >= rule.oldDays ? rule.oldPoints : rule.points,
      `Uncommitted work for ${plural(dirtyFor, 'day')}`,
    );
  }
  const unpushedFor = Math.max(0, ...clones.map((clone) => days(clone.unpushedSince)));
  if (unpushedFor >= THRESHOLDS.unpushedDays) {
    const rule = HEALTH_RULES.unpushed;
    add(
      'unpushed',
      unpushedFor >= rule.oldDays ? rule.oldPoints : rule.points,
      `Unpushed work for ${plural(unpushedFor, 'day')}`,
    );
  }

  const lastActive = [repo?.pushedAt ?? null, ...clones.map((clone) => clone.lastCommitAt)]
    .filter((at) => at !== null)
    .sort()
    .at(-1);
  // A project set aside is quiet on purpose; saying so here would also
  // tell every reader of health, agents among them, that it was set aside.
  if (!aside && lastActive !== undefined) {
    const quietFor = days(lastActive);
    const rule = HEALTH_RULES.quiet.find((entry) => quietFor >= entry.days);
    if (rule !== undefined) add('activity', rule.points, `Quiet for ${String(quietFor)} days`);
  }

  if (reasons.length === 0) add('activity', 0, 'Nothing wrong found');
  reasons.sort((a, b) => a.points - b.points);
  const score = Math.max(0, 100 + reasons.reduce((sum, reason) => sum + reason.points, 0));
  return { score, grade: gradeOf(score), reasons };
}

export function gradeOf(score: number): HealthGrade {
  return score >= HEALTH_RULES.grades.good
    ? 'good'
    : score >= HEALTH_RULES.grades.fair
      ? 'fair'
      : 'poor';
}
