import type { Health, RepoDetail } from '@repo-pulse/shared';
import { ExternalLink, Network, Pause, Play } from 'lucide-react';
import { Link, useParams } from 'react-router';
import { FeedRow } from '../activity/feed-row';
import { askSetAside, asideWords } from '../lib/aside';
import { ApiFailure } from '../lib/api';
import { useNow } from '../lib/now';
import { useAsideActions, useRepo, useStatus } from '../lib/queries';
import { DoneLane } from '../overview/done-lane';
import { MovingLane } from '../overview/moving-lane';
import { useNeedKeys } from '../overview/need-keys';
import { NeedsLane } from '../overview/needs-lane';
import { Button, LinkButton } from '../ui/button';
import { Glyph } from '../ui/glyph';
import { Icon } from '../ui/icons';
import { AgentSessions } from './agent-sessions';
import { Block, Branches, Clones, Issues, Nothing, Out, People, PullRequests } from './blocks';
import { CiHistory, CommitWeeks } from './charts';
import { Findings } from './findings';
import { branchesOf, peopleOf } from './logic';

const GRADE = {
  good: { glyph: 'ok', word: 'Good health' },
  fair: { glyph: 'warn', word: 'Fair health' },
  poor: { glyph: 'fail', word: 'Poor health' },
} as const;

/** The score with every reason behind it: what was taken off, and what was checked and found well. */
function HealthBreakdown({ health }: { health: Health }) {
  const grade = GRADE[health.grade];
  return (
    <section
      aria-label="Health"
      className="w-80 flex-none rounded-lg bg-surface px-4 py-3 max-sm:w-full"
    >
      <p className="mb-2 flex items-center gap-2">
        <Glyph kind={grade.glyph} size={20} />
        <span className="text-lg font-semibold">{health.score}</span>
        <span className="text-muted">{grade.word}</span>
      </p>
      <ul className="grid gap-1 text-sm">
        {health.reasons.map((reason) => (
          <li key={reason.signal} className="flex justify-between gap-4">
            <span className={reason.points < 0 ? undefined : 'text-muted'}>{reason.text}</span>
            {reason.points < 0 && <span className="flex-none font-medium">{reason.points}</span>}
          </li>
        ))}
      </ul>
    </section>
  );
}

function Header({ detail }: { detail: RepoDetail }) {
  const { row } = detail;
  const { resume } = useAsideActions();
  const project = { repo: row.id, name: row.name };
  const facts = [
    row.relation === 'local' ? 'On this machine only' : row.isPrivate ? 'Private' : 'Public',
    row.isFork && (row.upstream === null ? 'Fork' : `Fork of ${row.upstream}`),
    detail.isArchived && 'Archived',
    row.language,
    row.stars > 0 && `${row.stars.toLocaleString('en')} ${row.stars === 1 ? 'star' : 'stars'}`,
  ].filter((fact) => typeof fact === 'string');
  return (
    <header className="mb-4 flex flex-wrap items-start gap-x-8 gap-y-3">
      <div className="mr-auto min-w-0 max-w-[720px]">
        <p className="mb-1 text-sm">
          <Link to="/repos" className="text-muted hover:text-fg hover:underline">
            Repositories
          </Link>
        </p>
        <h1 className="text-xl font-semibold tracking-[-0.01em]">
          <span className="mono break-words">
            {row.owner !== null && <span className="font-normal text-muted">{row.owner}/</span>}
            {row.name}
          </span>
        </h1>
        <p className="mt-1 text-sm text-muted">{facts.join(' · ')}</p>
        {detail.description !== null && <p className="mt-2">{detail.description}</p>}
        {detail.aside !== null && (
          <p className="mt-2 flex items-start gap-1.5 text-sm">
            <Icon icon={Pause} size={14} className="mt-0.5 flex-none text-muted" />
            <span>
              <span className="font-medium">{asideWords(detail.aside.until)}:</span>{' '}
              {detail.aside.reason}
            </span>
          </p>
        )}
        <p className="mt-3 flex flex-wrap gap-2">
          {row.url !== null && (
            <LinkButton
              href={row.url}
              target="_blank"
              rel="noopener noreferrer"
              icon={ExternalLink}
            >
              Open on GitHub
            </LinkButton>
          )}
          {detail.sendTeam !== null && (
            // Opens Conductor's page for a new mission, filled in; the team is started there, or not.
            <LinkButton
              href={detail.sendTeam}
              target="_blank"
              rel="noopener noreferrer"
              icon={Network}
            >
              Send a team
            </LinkButton>
          )}
          {detail.aside === null ? (
            <Button
              icon={Pause}
              onClick={(event) => {
                // Set aside or not, the button stays: once set aside, it resumes the project.
                const button = event.currentTarget;
                askSetAside(project, () => button);
              }}
            >
              Set aside…
            </Button>
          ) : (
            <Button icon={Play} onClick={() => void resume(project)}>
              Resume project
            </Button>
          )}
        </p>
      </div>
      <HealthBreakdown health={row.health} />
    </header>
  );
}

/** The link to the full list on GitHub. The block lists only what involves the user. */
const allOpen = (open: number) =>
  open === 0 ? 'None open on GitHub' : `All ${open} open on GitHub`;

const LANES =
  'mb-6 grid grid-cols-[minmax(0,1.36fr)_minmax(0,1fr)_minmax(0,1fr)] items-start gap-4 max-md:grid-cols-2 max-sm:grid-cols-1 max-sm:gap-3';
const BLOCKS =
  'grid grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)] items-start gap-x-8 gap-y-6 max-md:grid-cols-1';
const COLUMN = 'grid grid-cols-[minmax(0,1fr)] gap-6';
const FEED_LISTED = 12;

/**
 * Everything about one repository: the same three states as the overview,
 * for this repository alone, then what is behind them. The page links out
 * to GitHub and never offers anything that would write to it.
 */
export function RepoPage() {
  const id = useParams()['*'] ?? '';
  const repo = useRepo(id);
  const status = useStatus().data;
  const now = useNow();
  const detail = repo.data;
  const selected = useNeedKeys(detail?.needs ?? []);

  if (detail === undefined) {
    if (repo.error instanceof ApiFailure && repo.error.status === 404) {
      return (
        <div className="grid justify-items-start gap-2 py-12">
          <h1 className="text-lg font-semibold">repo-pulse does not know this repository</h1>
          <p className="text-muted">
            <span className="mono">{id}</span> is not among the repositories that were read. It may
            have been renamed or removed, or the clone may have been moved.
          </p>
          <Link to="/repos" className="font-medium text-accent underline underline-offset-2">
            Go to all repositories
          </Link>
        </div>
      );
    }
    if (repo.isError) {
      return (
        <p className="py-12 text-muted">
          repo-pulse is not answering. This page fills in by itself when it is back.
        </p>
      );
    }
    return (
      <div aria-busy="true" aria-label="Loading the repository">
        <div className="mb-4 h-28 rounded-lg bg-surface" />
        <div className={LANES}>
          {['needs', 'moving', 'done'].map((zone) => (
            <div key={zone} className="h-56 rounded-xl bg-surface" />
          ))}
        </div>
      </div>
    );
  }

  const { row } = detail;
  const onGitHub = row.url !== null && row.relation !== 'local';
  const activityHref = `/activity?repo=${encodeURIComponent(row.id)}`;
  return (
    <>
      <Header detail={detail} />
      <div className={LANES}>
        <NeedsLane
          key={`needs:${row.id}`}
          needs={detail.needs}
          selected={selected}
          hidden={detail.hidden}
          projectAside={detail.aside !== null}
          filtered
          checkedAt={status?.lastSyncAt ?? null}
          now={now}
          className="max-md:col-span-2 max-sm:col-span-1"
        />
        <MovingLane key={`moving:${row.id}`} moving={detail.moving} now={now} />
        <DoneLane
          key={`done:${row.id}`}
          done={detail.done}
          filtered
          allHref={`${activityHref}&me=1`}
          now={now}
        />
      </div>

      <div className={BLOCKS}>
        <div className={COLUMN}>
          {onGitHub && (
            <>
              <Block
                id="block-prs"
                title="Pull requests"
                count={detail.pullRequests.length}
                aside={<Out href={`${row.url}/pulls`}>{allOpen(row.openPullRequests)}</Out>}
              >
                <PullRequests items={detail.pullRequests} now={now} />
              </Block>
              <Block
                id="block-issues"
                title="Issues"
                count={detail.issues.length}
                aside={<Out href={`${row.url}/issues`}>{allOpen(row.openIssues)}</Out>}
              >
                <Issues items={detail.issues} now={now} />
              </Block>
              <Block
                id="block-ci"
                title="CI history"
                aside={<Out href={`${row.url}/actions`}>All runs on GitHub</Out>}
              >
                <CiHistory runs={detail.runs} now={now} />
              </Block>
              <Block
                id="block-feed"
                title="Lately"
                aside={
                  <Link to={activityHref} className="text-muted hover:text-fg hover:underline">
                    All activity here
                  </Link>
                }
              >
                {detail.feed.length === 0 ? (
                  <Nothing>Nothing has happened here lately.</Nothing>
                ) : (
                  <ul>
                    {detail.feed.slice(0, FEED_LISTED).map((entry) => (
                      <FeedRow key={entry.id} entry={entry} now={now} showRepo={false} />
                    ))}
                  </ul>
                )}
              </Block>
            </>
          )}
        </div>
        <div className={COLUMN}>
          <Block
            id="block-clone"
            title="On this machine"
            count={detail.clones.length > 1 ? detail.clones.length : undefined}
          >
            <Clones clones={detail.clones} now={now} />
          </Block>
          {/* A session is placed by the folder it works in, so only a repository with a clone can have any. */}
          {detail.clones.length > 0 && (
            <Findings preflight={detail.preflight} clones={detail.clones} now={now} />
          )}
          {detail.clones.length > 0 && <AgentSessions repo={row.id} now={now} />}
          <Block id="block-commits" title="Commits">
            <CommitWeeks weeks={row.activity} now={now} />
          </Block>
          <Block id="block-branches" title="Branches">
            <Branches branches={branchesOf(detail)} />
          </Block>
          {onGitHub && (
            <Block id="block-people" title="Active here lately">
              <People people={peopleOf(detail.feed)} now={now} />
            </Block>
          )}
        </div>
      </div>
    </>
  );
}
