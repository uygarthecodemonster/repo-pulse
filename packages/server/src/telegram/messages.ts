import type { NeedItem, NeedKind, WeeklyReview } from '@repo-pulse/shared';

/*
 * What repo-pulse writes to Telegram. A message leaves the machine and is
 * kept by someone else, so it holds less than the page does:
 *
 * - A repository that is not public is not named, and neither is what is
 *   in it, unless the user turned that on. It is counted, as "a private
 *   repository".
 * - A secret, a waiting agent and anything of Conductor's are never
 *   described by their own title, which names a file, what a session is
 *   about or a mission: only by their kind. What is Conductor's does not
 *   name its project either: nothing it says leaves the machine.
 * - Nothing from a file, a comment or a session is ever part of a message.
 */

export interface Wording {
  /** Whether a repository may be named: it is public, or the user allowed private names. */
  named: (repo: string) => boolean;
  now: Date;
  timeZone: string;
}

const plural = (count: number, one: string, many = `${one}s`) =>
  `${String(count)} ${count === 1 ? one : many}`;

/** Each kind of need in words that name nothing. */
const KIND: Record<NeedKind, string> = {
  secret: 'A secret in uncommitted work',
  'agent-waiting': 'An agent is waiting for you',
  'mission-waiting': 'Conductor is waiting for you',
  'review-requested': 'A review is requested from you',
  'checks-failing': 'Checks are failing on a pull request of yours',
  conflict: 'A pull request of yours has conflicts',
  'changes-requested': 'Changes were requested on a pull request of yours',
  'unanswered-comment': 'A comment is waiting for your answer',
  'mission-failed': 'A mission in Conductor failed',
  'mission-stalled': 'A mission in Conductor has stalled',
  'mission-review': 'A mission in Conductor is ready to review',
  'mission-capped': 'A mission in Conductor is held at its budget',
  unpushed: 'Commits that are only on one machine',
  uncommitted: 'Uncommitted work that is getting old',
  'ci-failing': 'CI is failing on the default branch',
  'stale-pr': 'A pull request of yours has gone quiet',
  'project-quiet': 'A project of yours has gone quiet',
};

/** Each kind of need as a count, for the line that sums up the rest. */
const COUNTED: Record<NeedKind, [string, string]> = {
  secret: ['secret in uncommitted work', 'secrets in uncommitted work'],
  'agent-waiting': ['agent waiting', 'agents waiting'],
  'mission-waiting': ['mission waiting in Conductor', 'missions waiting in Conductor'],
  'review-requested': ['review requested', 'reviews requested'],
  'checks-failing': ['pull request with failing checks', 'pull requests with failing checks'],
  conflict: ['pull request with conflicts', 'pull requests with conflicts'],
  'changes-requested': [
    'pull request with changes requested',
    'pull requests with changes requested',
  ],
  'unanswered-comment': ['comment to answer', 'comments to answer'],
  'mission-failed': ['failed mission', 'failed missions'],
  'mission-stalled': ['stalled mission', 'stalled missions'],
  'mission-review': ['mission ready to review', 'missions ready to review'],
  'mission-capped': ['mission held at its budget', 'missions held at their budget'],
  unpushed: ['clone with unpushed commits', 'clones with unpushed commits'],
  uncommitted: ['clone with old uncommitted work', 'clones with old uncommitted work'],
  'ci-failing': ['default branch with failing CI', 'default branches with failing CI'],
  'stale-pr': ['stale pull request', 'stale pull requests'],
  'project-quiet': ['project gone quiet', 'projects gone quiet'],
};

/**
 * The kinds whose own title is never sent: it names a file, or what a
 * session is about, or a mission (contract §1.4: nothing of Conductor's
 * crosses the machine boundary).
 */
const NEVER_TITLED: readonly NeedKind[] = [
  'secret',
  'agent-waiting',
  'mission-waiting',
  'mission-failed',
  'mission-stalled',
  'mission-review',
  'mission-capped',
];
/** The kinds whose title is the pull request's or the issue's, with what is wrong added in words. */
const TITLED: Partial<Record<NeedKind, string>> = {
  'review-requested': 'review requested',
  'checks-failing': 'checks failing',
  conflict: 'conflicts',
  'changes-requested': 'changes requested',
  'unanswered-comment': 'comment to answer',
  'stale-pr': 'gone quiet',
};

const PRIVATE = 'a private repository';

/** A repository as it is written in a message: `owner/name`, or a folder's name for a clone that has no repository. */
function repoName(repo: string): string {
  if (!repo.startsWith('local:')) return repo;
  return repo.split(/[\\/]/).filter(Boolean).at(-1) ?? 'a local folder';
}

/** The kinds that come from Conductor, whose project is its word, as its titles are. */
const CONDUCTORS: readonly NeedKind[] = [
  'mission-waiting',
  'mission-failed',
  'mission-stalled',
  'mission-review',
  'mission-capped',
];

/** One need as one line. */
export function needLine(need: NeedItem, { named }: Pick<Wording, 'named'>): string {
  if (CONDUCTORS.includes(need.kind)) return `• ${KIND[need.kind]}`;
  if (!named(need.repo)) return `• ${KIND[need.kind]} · ${PRIVATE}`;
  const about = TITLED[need.kind];
  const what =
    NEVER_TITLED.includes(need.kind) || about === undefined
      ? KIND[need.kind]
      : `${need.title} (${about})`;
  return `• ${what} · ${repoName(need.repo)}`;
}

const day = (date: Date, timeZone: string) =>
  new Intl.DateTimeFormat('en-GB', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    timeZone,
  }).format(date);

/** How many lines a section lists before the rest is counted. */
const LISTED = 5;

function section(title: string, needs: readonly NeedItem[], wording: Wording): string[] {
  if (needs.length === 0) return [];
  const more = needs.length - LISTED;
  return [
    '',
    title,
    ...needs.slice(0, LISTED).map((need) => needLine(need, wording)),
    ...(more > 0 ? [`… and ${String(more)} more`] : []),
  ];
}

/** The kinds that the digest lists under "CI failing" and under "Unpushed work at risk". */
const CI: readonly NeedKind[] = ['checks-failing', 'ci-failing'];
const AT_RISK: readonly NeedKind[] = ['unpushed', 'uncommitted'];

/**
 * The morning digest: what cannot wait, where CI is failing, what work
 * exists on one machine only, and a count of the rest.
 */
export function digestText(needs: readonly NeedItem[], wording: Wording): string {
  const head = `repo-pulse · ${day(wording.now, wording.timeZone)}`;
  if (needs.length === 0) return `${head}\n\nNothing needs you this morning.`;
  const urgent = needs.filter((need) => need.urgency === 'now');
  const rest = needs.filter((need) => need.urgency !== 'now');
  const ci = rest.filter((need) => CI.includes(need.kind));
  const risk = rest.filter((need) => AT_RISK.includes(need.kind));
  const other = rest.filter((need) => !CI.includes(need.kind) && !AT_RISK.includes(need.kind));

  const counts = new Map<NeedKind, number>();
  for (const need of other) counts.set(need.kind, (counts.get(need.kind) ?? 0) + 1);
  const also = [...counts].map(([kind, count]) => plural(count, ...COUNTED[kind]));

  return [
    head,
    '',
    urgent.length === 0
      ? `${plural(needs.length, 'thing needs', 'things need')} you, none of them urgently.`
      : `${plural(needs.length, 'thing needs', 'things need')} you, ${String(urgent.length)} of them now.`,
    ...section("Can't wait", urgent, wording),
    ...section('CI failing', ci, wording),
    ...section('Unpushed work at risk', risk, wording),
    ...(also.length > 0 ? ['', `Also: ${also.join(', ')}.`] : []),
  ].join('\n');
}

/** An alert about things that began to need the user just now. */
export function alertText(needs: readonly NeedItem[], wording: Pick<Wording, 'named'>): string {
  const head =
    needs.length === 1
      ? 'repo-pulse · needs you now'
      : `repo-pulse · ${String(needs.length)} things need you now`;
  const more = needs.length - LISTED;
  return [
    head,
    ...needs.slice(0, LISTED).map((need) => needLine(need, wording)),
    ...(more > 0 ? [`… and ${String(more)} more`] : []),
  ].join('\n');
}

const hours = (value: number) => String(Math.round(value * 10) / 10);

/** The week in one sentence: what was finished first. */
function weekSentence({ totals, projects }: Pick<WeeklyReview, 'totals' | 'projects'>): string {
  const parts = [
    totals.merged > 0 && plural(totals.merged, 'pull request merged', 'pull requests merged'),
    totals.missions > 0 && plural(totals.missions, 'mission finished', 'missions finished'),
    totals.reviewed > 0 && `${plural(totals.reviewed, 'review')} given`,
    totals.cleared > 0 && plural(totals.cleared, 'problem cleared', 'problems cleared'),
    totals.released > 0 && plural(totals.released, 'release'),
    totals.commits > 0 &&
      `${plural(totals.commits, 'commit')} in ${plural(
        projects.filter((project) => project.commits > 0).length,
        'project',
      )}`,
    totals.agentHours > 0 && `${hours(totals.agentHours)} agent hours`,
  ].filter((part) => typeof part === 'string');
  if (parts.length === 0) return 'A quiet week: nothing was committed, merged or cleared.';
  const last = parts.pop() ?? '';
  return `${parts.length === 0 ? last : `${parts.join(', ')} and ${last}`}.`;
}

/**
 * The weekly review as a message: the week in a sentence, what was worked
 * on, what was merged, and how much is left to take into the next week.
 */
export function weeklyText(review: WeeklyReview, wording: Wording): string {
  const range = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long' }).formatRange(
    new Date(`${review.week}T12:00:00`),
    new Date(`${review.ends}T12:00:00`),
  );
  const lines = [
    `repo-pulse · your week, ${range.replace(/\s*–\s*/, '–')}`,
    '',
    weekSentence(review),
  ];

  // A project the week has only for Conductor's missions is left out: a
  // message never ties Conductor to a project. Its missions are still in
  // the sentence above, as a count.
  const worked = review.projects.filter(
    (project) => project.commits + project.merged > 0 || project.agentHours > 0,
  );
  const open = worked.filter((project) => wording.named(project.repo));
  const hidden = worked.filter((project) => !wording.named(project.repo));
  if (worked.length > 0) {
    lines.push('', 'Worked on');
    for (const project of open.slice(0, LISTED)) {
      const parts = [
        project.commits > 0 && plural(project.commits, 'commit'),
        project.merged > 0 && `${String(project.merged)} merged`,
        project.agentHours > 0 && `${hours(project.agentHours)} h of agents`,
      ].filter((part) => typeof part === 'string');
      lines.push(`• ${repoName(project.repo)}: ${parts.join(', ')}`);
    }
    if (open.length > LISTED) lines.push(`… and ${String(open.length - LISTED)} more`);
    if (hidden.length > 0) {
      const commits = hidden.reduce((sum, project) => sum + project.commits, 0);
      const agentHours = hidden.reduce((sum, project) => sum + project.agentHours, 0);
      const parts = [
        commits > 0 && plural(commits, 'commit'),
        agentHours > 0 && `${hours(agentHours)} h of agents`,
      ].filter((part) => typeof part === 'string');
      lines.push(
        `• ${plural(hidden.length, 'private repository', 'private repositories')}${parts.length > 0 ? `: ${parts.join(', ')}` : ''}`,
      );
    }
  }

  if (review.merged.length > 0) {
    lines.push('', 'Merged');
    const named = review.merged.filter((item) => wording.named(item.repo));
    for (const item of named.slice(0, LISTED)) {
      lines.push(`• ${item.title} · ${repoName(item.repo)}`);
    }
    const unnamed = review.merged.length - Math.min(named.length, LISTED);
    if (unnamed > 0)
      lines.push(
        named.length === 0
          ? `• ${plural(unnamed, 'pull request')}`
          : `… and ${String(unnamed)} more`,
      );
  }

  const left = [
    review.atRisk.length > 0 && `${String(review.atRisk.length)} at risk`,
    review.stale.length > 0 && `${String(review.stale.length)} stale`,
  ].filter((part) => typeof part === 'string');
  lines.push(
    '',
    left.length === 0
      ? 'Nothing is at risk or stale going into next week.'
      : `To take into next week: ${left.join(', ')}.`,
  );
  const { active, of } = review.activeWeeks;
  if (active > 0) lines.push(`Active in ${String(active)} of the last ${String(of)} weeks.`);
  return lines.join('\n');
}
