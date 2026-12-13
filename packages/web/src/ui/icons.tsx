import type { Action, DoneKind, FeedKind, MovingKind, NeedKind } from '@repo-pulse/shared';
import {
  ArrowUpFromLine,
  ArrowUpRight,
  CalendarClock,
  Check,
  CircleCheck,
  CircleDot,
  CirclePause,
  CircleX,
  ClipboardCheck,
  CodeXml,
  Copy,
  Eye,
  FilePenLine,
  GitBranch,
  GitCommitHorizontal,
  GitCompareArrows,
  GitMerge,
  GitPullRequest,
  GitPullRequestClosed,
  GitPullRequestDraft,
  Gauge,
  Hand,
  Hourglass,
  KeyRound,
  MessageSquare,
  MessageSquareText,
  MessageSquareWarning,
  Network,
  Rocket,
  SquareTerminal,
  TimerOff,
  Users,
  Workflow,
  type LucideIcon,
} from 'lucide-react';

/*
 * One icon per kind of thing, so that kind can be read without colour.
 * All of them are Lucide's (ISC licence), at one size and one stroke.
 */
export const NEED_ICON: Record<NeedKind, LucideIcon> = {
  secret: KeyRound,
  'agent-waiting': SquareTerminal,
  // Conductor's: something its team asks, a team that failed, stalled, is ready or is held at its budget.
  'mission-waiting': Hand,
  'review-requested': Eye,
  'checks-failing': Workflow,
  conflict: GitCompareArrows,
  'changes-requested': MessageSquareWarning,
  'unanswered-comment': MessageSquare,
  'mission-failed': CircleX,
  'mission-stalled': TimerOff,
  'mission-review': ClipboardCheck,
  'mission-capped': Gauge,
  unpushed: ArrowUpFromLine,
  uncommitted: FilePenLine,
  'ci-failing': Workflow,
  'stale-pr': Hourglass,
  // A project the user has left: a day long past on the calendar.
  'project-quiet': CalendarClock,
};

export const MOVING_ICON: Record<MovingKind, LucideIcon> = {
  // A team of Conductor's at work, and one it holds.
  'mission-running': Network,
  'agent-working': SquareTerminal,
  'ci-running': Workflow,
  'ready-to-merge': GitMerge,
  'in-review': Users,
  draft: GitPullRequestDraft,
  branch: GitBranch,
  'mission-held': CirclePause,
};

export const DONE_ICON: Record<DoneKind, LucideIcon> = {
  merged: GitMerge,
  reviewed: Eye,
  resolved: Check,
  released: Rocket,
  closed: CircleDot,
  mission: Network,
};

export const FEED_ICON: Record<FeedKind, LucideIcon> = {
  push: GitCommitHorizontal,
  'pr-opened': GitPullRequest,
  'pr-merged': GitMerge,
  'pr-closed': GitPullRequestClosed,
  'issue-opened': CircleDot,
  'issue-closed': CircleCheck,
  comment: MessageSquare,
  review: Eye,
  'review-comment': MessageSquareText,
  release: Rocket,
  ci: Workflow,
};

/** How an action is carried out: a link out, a command on the clipboard, or the editor. */
export const ACTION_ICON: Record<Action['method'], LucideIcon> = {
  link: ArrowUpRight,
  copy: Copy,
  editor: CodeXml,
};

export interface IconProps {
  icon: LucideIcon;
  size?: number;
  className?: string;
}

/** A utility icon. It is decoration beside a label, so it is hidden from screen readers. */
export function Icon({ icon: Shape, size = 16, className }: IconProps) {
  return <Shape size={size} strokeWidth={1.75} aria-hidden className={className} />;
}
