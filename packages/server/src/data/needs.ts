import {
  compareUrgency,
  NEED_KINDS,
  type Action,
  type AgentSession,
  type CiRun,
  type CloneFindings,
  type Finding,
  type Issue,
  type NeedItem,
  type NeedKind,
  type PullRequest,
  type Repository,
  type TrackedClone,
  type Urgency,
} from '@repo-pulse/shared';
import { buildMissionNeeds, type MissionNeedsInput } from './mission-needs.js';
import { quietNeeds, type QuietInput } from './neglect.js';

/** After how many days each kind of thing starts to need the user, or becomes more urgent. */
export const THRESHOLDS = {
  /** A reviewer who has been asked this long is blocking someone: the request cannot wait. */
  reviewNowDays: 3,
  /** Uncommitted work this old is no longer work in progress. */
  uncommittedDays: 3,
  uncommittedSoonDays: 7,
  /** Commits that exist only on this machine for this long are at risk. */
  unpushedDays: 1,
  unpushedSoonDays: 3,
  /** An open pull request of the user's with no activity for this long is stale. */
  stalePrDays: 14,
} as const;

export interface NeedsInput {
  /** The login of the signed-in user, or null before the first sync. */
  viewer: string | null;
  pullRequests: readonly PullRequest[];
  issues: readonly Issue[];
  clones: readonly TrackedClone[];
  repos: readonly Repository[];
  runs: readonly CiRun[];
  /** The sessions of coding agents, when there are any. Only the ones waiting for the user matter here. */
  agents?: readonly AgentSession[];
  /** The page in Conductor of each mission a session is marked for, by its id, when there is a Conductor to link to. */
  missionLinks?: ReadonlyMap<string, string>;
  /** What preflight found in uncommitted work, clone by clone. Only the secrets matter here. */
  findings?: readonly CloneFindings[];
  /** What Conductor said, when it is on and live. Only what it waits for matters here. */
  conductor?: Omit<MissionNeedsInput, 'now'> | null;
  /** What says whether a project has gone quiet, when that is looked for. */
  quiet?: QuietInput | null;
  now: Date;
}

const DAY = 24 * 60 * 60 * 1000;

const plural = (count: number, word: string, many = `${word}s`) =>
  `${String(count)} ${count === 1 ? word : many}`;
const link = (label: string, target: string): Action => ({ label, method: 'link', target });
const copy = (label: string, target: string): Action => ({ label, method: 'copy', target });

/** The id a local clone's items are filed under: its repository, or its folder when it has none. */
export function cloneRepoId(clone: Pick<TrackedClone, 'repoId' | 'path'>): string {
  return clone.repoId ?? `local:${clone.path}`;
}

/** A link that opens a folder in the editor. The server opens nothing itself. */
export function editorLink(
  folder: string,
  file: string | null = null,
  line: number | null = null,
): string {
  const target = file === null ? folder : `${folder.replace(/[\\/]+$/, '')}/${file}`;
  const at = file === null || line === null ? '' : `:${String(line)}`;
  return `vscode://file/${encodeURI(target.replaceAll('\\', '/'))}${at}`;
}

const CHECK_WORDS = {
  failing: 'Checks failing',
  running: 'Checks running',
  passing: 'Checks passing',
  none: 'No checks',
};

/**
 * Everything that needs the user, ranked. Each item says what it is, shows
 * the fact behind it, says why it matters and carries its next step.
 *
 * The rules are plain on purpose, so that the page can always answer
 * "why is this here?": every item is one fact about one pull request,
 * issue, clone or branch.
 */
export function buildNeeds(input: NeedsInput): NeedItem[] {
  const needs = [
    ...(input.findings ?? []).flatMap(secretNeeds),
    ...(input.agents ?? []).flatMap((agent) => agentNeeds(agent, input.missionLinks)),
    ...(input.conductor
      ? buildMissionNeeds({ ...input.conductor, repos: input.repos, now: input.now })
      : []),
    ...input.pullRequests.flatMap((pr) => pullRequestNeeds(pr, input)),
    ...input.issues.flatMap((issue) => issueNeeds(issue, input)),
    ...input.clones.flatMap((clone) => cloneNeeds(clone, input.now)),
    ...input.repos.flatMap((repo) => defaultBranchNeeds(repo, input.runs)),
    ...(input.quiet ? quietNeeds({ ...input.quiet, ...input }) : []),
  ];
  return rankNeeds(needs);
}

/** Most urgent first; within one urgency by kind, and within one kind the one that has waited longest. */
export function rankNeeds(needs: readonly NeedItem[]): NeedItem[] {
  return [...needs].sort(
    (a, b) =>
      compareUrgency(a.urgency, b.urgency) ||
      NEED_KINDS.indexOf(a.kind) - NEED_KINDS.indexOf(b.kind) ||
      a.since.localeCompare(b.since) ||
      a.id.localeCompare(b.id),
  );
}

/** The command that shows the user what preflight found, where they work. */
export const PREFLIGHT_COMMAND = 'preflight check --all';

/**
 * A credential in uncommitted work. It is the one thing that comes before
 * everything else: once it is committed and pushed it cannot be taken
 * back. It is named by its kind, its file and its line, and never shown.
 */
function secretNeeds(found: CloneFindings): NeedItem[] {
  const secrets = found.findings.filter((finding) => finding.secret);
  const [first] = secrets;
  if (first === undefined) return [];
  const where = (finding: Finding) =>
    finding.line === null ? finding.path : `${finding.path}, line ${String(finding.line)}`;
  const files = new Set(secrets.map((finding) => finding.path)).size;
  return [
    {
      id: `secret:${found.clone}`,
      kind: 'secret',
      urgency: 'now',
      repo: found.repo,
      title:
        secrets.length === 1
          ? `Secret in ${first.path}`
          : `${String(secrets.length)} secrets in uncommitted work`,
      evidence:
        secrets.length === 1
          ? `${first.message} in ${where(first)}. Found by preflight in changes that are not committed yet.`
          : `${first.message} in ${where(first)}, and ${String(secrets.length - 1)} more in ${plural(files, 'file')}. Found by preflight in changes that are not committed yet.`,
      risk: 'Once it is committed and pushed it cannot be taken back. Remove it, and rotate it if it is real.',
      since: found.checkedAt,
      primary: {
        label: 'Open in editor',
        method: 'editor',
        target: editorLink(found.clone, first.path, first.line),
      },
      more: [copy('Copy preflight command', PREFLIGHT_COMMAND)],
    },
  ];
}

/**
 * The page in Conductor of the mission a session works for, or null for
 * the user's own sessions and when there is no Conductor to link to. A
 * team's session is shown with the user's own while its team does not
 * speak for it, and still leads into Conductor this way.
 */
export function missionLinkOf(
  agent: Pick<AgentSession, 'mission'>,
  links: ReadonlyMap<string, string> = new Map(),
): string | null {
  return agent.mission === null ? null : (links.get(agent.mission.id) ?? null);
}

/** An agent that stopped in the middle of its work to ask the user for a permission or an answer. */
function agentNeeds(agent: AgentSession, links?: ReadonlyMap<string, string>): NeedItem[] {
  if (agent.state !== 'waiting' || agent.waitingSince === null) return [];
  const resume = copy('Copy resume command', agent.resume);
  const editor: Action | null =
    agent.editor === null
      ? null
      : { label: 'Open in editor', method: 'editor', target: agent.editor };
  const mission = missionLinkOf(agent, links);
  return [
    {
      id: `agent-waiting:${agent.id}`,
      kind: 'agent-waiting',
      urgency: 'now',
      repo: agent.repo ?? `local:${agent.folder}`,
      title: agent.title ?? `Agent waiting in ${agent.name}`,
      evidence: `A Claude Code session${agent.branch === null ? '' : ` on ${agent.branch}`} stopped to ask for a permission or an answer.`,
      risk: 'It does nothing until you answer.',
      since: agent.waitingSince,
      // The session waits in the terminal it runs in, which is most often the editor's.
      primary: editor ?? resume,
      more: [
        ...(editor === null ? [] : [resume]),
        ...(mission === null ? [] : [link('Open mission', mission)]),
      ],
    },
  ];
}

function pullRequestNeeds(pr: PullRequest, { viewer, runs, now }: NeedsInput): NeedItem[] {
  if (pr.state !== 'open') return [];
  const needs: NeedItem[] = [];
  const open = link('Open pull request', pr.url);
  const item = (
    kind: NeedKind,
    urgency: Urgency,
    since: string,
    evidence: string,
    risk: string,
    primary: Action,
    more: Action[] = [open],
  ) => {
    needs.push({
      id: `${kind}:${pr.id}`,
      kind,
      urgency,
      repo: pr.repo,
      title: pr.title,
      evidence,
      risk,
      since,
      primary,
      more,
    });
  };
  const me = viewer?.toLowerCase();
  const byOther = (login: string) => login.toLowerCase() !== me;

  if (pr.involvement.reviewRequested) {
    const requests = pr.reviewRequests.filter((request) => request.reviewer.toLowerCase() === me);
    const since = (requests.at(-1) ?? pr.reviewRequests.at(-1))?.at ?? pr.updatedAt;
    const waited = now.getTime() - Date.parse(since);
    item(
      'review-requested',
      waited >= THRESHOLDS.reviewNowDays * DAY ? 'now' : 'soon',
      since,
      `${pr.author} asked for your review. ${String(pr.additions)} added, ${String(pr.deletions)} removed in ${plural(pr.changedFiles, 'file')}. ${CHECK_WORDS[pr.checks]}.`,
      `${pr.author} cannot merge without it.`,
      link('Review changes', `${pr.url}/files`),
    );
  }

  // A draft is still being written, so its red checks are work in progress, not a problem.
  if (!pr.involvement.mine || pr.isDraft) return needs;

  if (pr.checks === 'failing') {
    const run = runs.find(
      (entry) => entry.repo === pr.repo && entry.branch === pr.headRef && entry.state === 'failing',
    );
    item(
      'checks-failing',
      'soon',
      run?.startedAt ?? pr.updatedAt,
      run ? `${run.workflow} failed on ${pr.headRef}.` : `Checks are failing on ${pr.headRef}.`,
      'It cannot be merged until they pass.',
      run ? link('Open failing run', run.url) : link('Open failing checks', `${pr.url}/checks`),
    );
  }

  if (pr.mergeable === 'conflicting') {
    item(
      'conflict',
      'soon',
      pr.updatedAt,
      `Conflicts with ${pr.baseRef}.`,
      'It cannot be merged until the conflicts are resolved.',
      link('Open conflicts', `${pr.url}/conflicts`),
      [copy('Copy merge command', `git fetch origin && git merge origin/${pr.baseRef}`), open],
    );
  }

  const blocking = pr.reviews.filter(
    (review) => review.state === 'changes-requested' && byOther(review.author),
  );
  if (pr.reviewDecision === 'changes-requested') {
    const names = blocking.map((review) => review.author).join(', ');
    item(
      'changes-requested',
      'soon',
      blocking.map((review) => review.at).find((at) => at !== null) ?? pr.updatedAt,
      names === '' ? 'A reviewer requested changes.' : `${names} requested changes.`,
      'Reviewers are waiting for an update.',
      link('Open review', `${pr.url}/files`),
    );
  } else if (pr.lastComment !== null && !pr.lastComment.byBot && byOther(pr.lastComment.author)) {
    item(
      'unanswered-comment',
      'soon',
      pr.lastComment.at,
      `${pr.lastComment.author} commented: ${pr.lastComment.excerpt}`,
      'The last word is not yours.',
      link('Open comment', pr.lastComment.url),
    );
  } else if (pr.openThreads > 0) {
    item(
      'unanswered-comment',
      'soon',
      pr.updatedAt,
      `${plural(pr.openThreads, 'review thread')} still open.`,
      'Reviewers are waiting for an answer.',
      link('Open review threads', `${pr.url}/files`),
    );
  }

  if (
    needs.length === 0 &&
    now.getTime() - Date.parse(pr.updatedAt) >= THRESHOLDS.stalePrDays * DAY
  ) {
    item(
      'stale-pr',
      'later',
      pr.updatedAt,
      `No activity for more than ${String(THRESHOLDS.stalePrDays)} days.`,
      `It drifts further from ${pr.baseRef} every day.`,
      open,
      [],
    );
  }
  return needs;
}

function issueNeeds(issue: Issue, { viewer }: NeedsInput): NeedItem[] {
  const comment = issue.lastComment;
  const mine = issue.involvement.mine || issue.involvement.assigned;
  if (issue.state !== 'open' || !mine || comment === null || comment.byBot) return [];
  if (comment.author.toLowerCase() === viewer?.toLowerCase()) return [];
  return [
    {
      id: `unanswered-comment:${issue.id}`,
      kind: 'unanswered-comment',
      urgency: 'later',
      repo: issue.repo,
      title: issue.title,
      evidence: `${comment.author} commented: ${comment.excerpt}`,
      risk: 'The last word is not yours.',
      since: comment.at,
      primary: link('Open comment', comment.url),
      more: [link('Open issue', issue.url)],
    },
  ];
}

function cloneNeeds(clone: TrackedClone, now: Date): NeedItem[] {
  const needs: NeedItem[] = [];
  const repo = cloneRepoId(clone);
  const editor: Action = {
    label: 'Open in editor',
    method: 'editor',
    target: editorLink(clone.path),
  };
  const where = clone.branch ?? 'a detached HEAD';
  const age = (since: string | null) => (since === null ? 0 : now.getTime() - Date.parse(since));

  if (clone.conflicted > 0) {
    needs.push({
      id: `conflict:clone:${clone.path}`,
      kind: 'conflict',
      urgency: 'soon',
      repo,
      title: `${plural(clone.conflicted, 'file')} with merge conflicts`,
      evidence: `A merge stopped half-way on ${where}.`,
      risk: 'Nothing can be committed until it is finished or aborted.',
      since: clone.dirtySince ?? clone.scannedAt,
      primary: editor,
      more: [copy('Copy folder path', clone.path)],
    });
  }

  const commits = clone.ahead ?? 0;
  const branches = clone.unpushedBranches.filter((name) => name !== clone.branch || commits === 0);
  if (clone.unpushedSince !== null && age(clone.unpushedSince) >= THRESHOLDS.unpushedDays * DAY) {
    const current = commits > 0 && clone.branch !== null;
    const target = current ? clone.branch : (branches[0] ?? clone.branch);
    const push =
      current && clone.upstream !== null
        ? `git -C "${clone.path}" push`
        : `git -C "${clone.path}" push -u origin ${target ?? 'HEAD'}`;
    const others =
      branches.length > 0
        ? ` ${plural(branches.length, 'branch', 'branches')} never pushed: ${branches.slice(0, 3).join(', ')}.`
        : '';
    needs.push({
      id: `unpushed:${clone.path}`,
      kind: 'unpushed',
      urgency: age(clone.unpushedSince) >= THRESHOLDS.unpushedSoonDays * DAY ? 'soon' : 'later',
      repo,
      title: current
        ? `${plural(commits, 'unpushed commit')} on ${where}`
        : `${plural(branches.length, 'branch', 'branches')} never pushed`,
      evidence: `Only on this machine.${current ? others : ` ${branches.slice(0, 3).join(', ')}.`}`,
      risk: 'A failed disk would take this work with it.',
      since: clone.unpushedSince,
      primary: copy('Copy push command', push),
      more: [editor],
    });
  }

  const dirty = clone.changed + clone.untracked;
  if (
    dirty > 0 &&
    clone.conflicted === 0 &&
    age(clone.dirtySince) >= THRESHOLDS.uncommittedDays * DAY
  ) {
    const parts = [
      clone.changed > 0 ? plural(clone.changed, 'changed file') : null,
      clone.untracked > 0 ? `${String(clone.untracked)} untracked` : null,
    ].filter((part) => part !== null);
    needs.push({
      id: `uncommitted:${clone.path}`,
      kind: 'uncommitted',
      urgency: age(clone.dirtySince) >= THRESHOLDS.uncommittedSoonDays * DAY ? 'soon' : 'later',
      repo,
      title: `${parts.join(', ')}, uncommitted`,
      evidence: `On ${where}${clone.stashes > 0 ? `, with ${plural(clone.stashes, 'stash', 'stashes')}` : ''}.`,
      risk: 'Uncommitted work has no history and no copy.',
      since: clone.dirtySince ?? clone.scannedAt,
      primary: editor,
      more: [copy('Copy folder path', clone.path)],
    });
  }
  return needs;
}

/** A failing default branch of a repository the user owns. Other people's are theirs to fix. */
function defaultBranchNeeds(repo: Repository, runs: readonly CiRun[]): NeedItem[] {
  if (repo.relation !== 'owner' || repo.defaultBranch === null) return [];
  const failing = failingWorkflows(runs, repo.id, repo.defaultBranch);
  const first = failing[0];
  if (first === undefined) return [];
  return [
    {
      id: `ci-failing:${repo.id}`,
      kind: 'ci-failing',
      urgency: 'soon',
      repo: repo.id,
      title: `CI failing on ${repo.defaultBranch}`,
      evidence: `${failing.map((entry) => entry.latest.workflow).join(', ')} failed.`,
      risk: `Every new branch starts from a broken ${repo.defaultBranch}.`,
      since: failing.map((entry) => entry.since).sort()[0] ?? first.since,
      primary: link('Open failing run', first.latest.url),
      more: [link('Open all runs', `${repo.url}/actions`)],
    },
  ];
}

/**
 * The workflows whose newest finished run on a branch failed, each with the
 * start of its current run of failures. `runs` is newest first.
 */
export function failingWorkflows(
  runs: readonly CiRun[],
  repo: string,
  branch: string,
): { latest: CiRun; since: string }[] {
  const byWorkflow = new Map<string, CiRun[]>();
  for (const run of runs) {
    if (run.repo !== repo || run.branch !== branch) continue;
    if (run.state !== 'failing' && run.state !== 'passing') continue;
    byWorkflow.set(run.workflow, [...(byWorkflow.get(run.workflow) ?? []), run]);
  }
  const failing: { latest: CiRun; since: string }[] = [];
  for (const history of byWorkflow.values()) {
    const latest = history[0];
    if (latest?.state !== 'failing') continue;
    const passed = history.findIndex((run) => run.state === 'passing');
    const streak = passed === -1 ? history : history.slice(0, passed);
    failing.push({ latest, since: streak.at(-1)?.startedAt ?? latest.startedAt });
  }
  return failing;
}
