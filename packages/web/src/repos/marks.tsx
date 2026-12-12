import type { CheckState, Health, HealthGrade, RepoRow, Urgency } from '@repo-pulse/shared';
import { GitFork, Laptop, Lock } from 'lucide-react';
import { cn } from '../lib/cn';
import { plural } from '../lib/time';
import { URGENCY_WORD } from '../ui/disc';
import { Glyph, type GlyphKind } from '../ui/glyph';
import { Icon } from '../ui/icons';
import { Tip } from '../ui/tooltip';

/** The address of a repository's own page. The slashes of its id stay slashes. */
export function repoPath(id: string): string {
  return `/repos/${id.split('/').map(encodeURIComponent).join('/')}`;
}

const GRADE: Record<HealthGrade, { glyph: GlyphKind; word: string }> = {
  good: { glyph: 'ok', word: 'Good' },
  fair: { glyph: 'warn', word: 'Fair' },
  poor: { glyph: 'fail', word: 'Poor' },
};

/** Every reason behind a score, the biggest deduction first. */
export function HealthReasons({ health }: { health: Health }) {
  return (
    <span className="grid gap-0.5">
      {health.reasons.map((reason) => (
        <span key={reason.signal} className="flex justify-between gap-4">
          <span>{reason.text}</span>
          <span>{reason.points === 0 ? '' : reason.points}</span>
        </span>
      ))}
    </span>
  );
}

/** A repository's health: its grade as a glyph, its score, and the main reason. The rest is one hover away. */
export function HealthMark({ health, reason = true }: { health: Health; reason?: boolean }) {
  const grade = GRADE[health.grade];
  const main = health.reasons[0];
  return (
    <Tip text={<HealthReasons health={health} />}>
      {/* Focusable, so the reasons can be reached from the keyboard. */}
      {/* eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex */}
      <span tabIndex={0} className="flex min-w-0 items-center gap-2 rounded-sm">
        <Glyph kind={grade.glyph} label={`${grade.word} health`} />
        <span className="w-[3ch] flex-none text-right font-medium">{health.score}</span>
        {reason && main !== undefined && health.score < 100 && (
          <span className="truncate text-sm text-muted max-sm:hidden">{main.text}</span>
        )}
      </span>
    </Tip>
  );
}

const CI: Record<CheckState, { glyph: GlyphKind; word: string }> = {
  failing: { glyph: 'fail', word: 'Failing' },
  running: { glyph: 'run', word: 'Running' },
  passing: { glyph: 'ok', word: 'Passing' },
  none: { glyph: 'none', word: 'No runs' },
};

/** The newest workflow run on the default branch, as a glyph and a word, linked to the run. */
export function CiMark({ ci }: { ci: RepoRow['ci'] }) {
  const { glyph, word } = CI[ci.state];
  if (ci.state === 'none') return <span className="sr-only">{word}</span>;
  const content = (
    <>
      <Glyph kind={glyph} />
      <span className={ci.state === 'failing' ? 'font-medium' : 'text-muted'}>{word}</span>
    </>
  );
  return ci.url === null ? (
    <span className="flex items-center gap-2">{content}</span>
  ) : (
    <a
      href={ci.url}
      target="_blank"
      rel="noopener noreferrer"
      className="flex items-center gap-2 hover:underline"
    >
      {content}
    </a>
  );
}

/**
 * Twelve weeks of the user's commits as twelve bars. A week without commits
 * has no bar: it is not a zero to be looked at.
 */
export function Spark({ weeks }: { weeks: readonly number[] }) {
  const total = weeks.reduce((sum, count) => sum + count, 0);
  const top = Math.max(1, ...weeks);
  const height = 20;
  return (
    <svg
      width={weeks.length * 6 - 2}
      height={height}
      role="img"
      aria-label={`${plural(total, 'commit')} of yours in ${weeks.length} weeks`}
    >
      {weeks.map((count, index) => {
        if (count === 0) return null;
        const bar = Math.max(2, Math.round((count / top) * height));
        return (
          <rect
            key={index}
            x={index * 6}
            y={height - bar}
            width={4}
            height={bar}
            rx={1}
            className="fill-heat-3"
          />
        );
      })}
    </svg>
  );
}

const PILL: Record<Urgency, string> = {
  now: 'bg-fail text-surface',
  soon: 'bg-warn text-surface',
  later: 'text-muted shadow-[inset_0_0_0_1.5px_var(--border)]',
};

/** How many things need the user in a repository, filled by the most urgent of them. */
export function NeedsPill({ count, urgency }: { count: number; urgency: Urgency | null }) {
  if (count === 0 || urgency === null) return <span className="size-5 flex-none" />;
  const words = `${plural(count, 'thing needs', 'things need')} you: ${URGENCY_WORD[urgency].toLowerCase()}`;
  return (
    <span
      title={words}
      className={cn(
        'grid h-5 min-w-5 flex-none place-items-center rounded-full px-1 text-xs font-bold',
        PILL[urgency],
      )}
    >
      <span aria-hidden>{count}</span>
      <span className="sr-only">{words}</span>
    </span>
  );
}

/** A repository's name with its owner, and what kind of repository it is. */
export function RepoName({
  row,
}: {
  row: Pick<RepoRow, 'owner' | 'name' | 'isPrivate' | 'isFork' | 'relation' | 'upstream'>;
}) {
  return (
    <span className="flex min-w-0 items-center gap-1.5">
      <span className="truncate">
        <span className="mono">
          {row.owner !== null && (
            <span className="font-normal text-muted max-sm:hidden">{row.owner}/</span>
          )}
          {row.name}
        </span>
      </span>
      {row.relation === 'local' ? (
        <span title="On this machine only" className="flex-none text-muted">
          <Icon icon={Laptop} size={12} />
          <span className="sr-only">On this machine only</span>
        </span>
      ) : (
        row.isPrivate && (
          <span title="Private" className="flex-none text-muted">
            <Icon icon={Lock} size={12} />
            <span className="sr-only">Private</span>
          </span>
        )
      )}
      {row.isFork && (
        <span
          title={row.upstream === null ? 'A fork' : `A fork of ${row.upstream}`}
          className="flex-none text-muted"
        >
          <Icon icon={GitFork} size={12} />
          <span className="sr-only">Fork</span>
        </span>
      )}
    </span>
  );
}
