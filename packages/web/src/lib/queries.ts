import type {
  Agents,
  FeedKind,
  FeedList,
  Meta,
  NeedItem,
  NeedsList,
  Overview,
  PullList,
  RepoDetail,
  RepoList,
  Settings,
  Stats,
  SyncStatus,
  WeeklyReview,
} from '@repo-pulse/shared';
import { keepPreviousData, QueryClient, useQuery, useQueryClient } from '@tanstack/react-query';
import { ApiFailure, getJson, postJson } from './api';
import { showToast } from './toast';

/*
 * What the page reads. Everything comes from the local server, which
 * answers from its cache in a few milliseconds, so nothing here shows a
 * spinner: a view keeps what it has until the newer answer is in.
 */

/** Every query that reads cached data starts with this, so that one call refreshes them all. */
export const DATA = ['data'] as const;
export const STATUS = ['status'] as const;

export function createQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: {
        // The event stream says when something changed; this is the fallback for when it is down.
        staleTime: 20_000,
        refetchInterval: 60_000,
        placeholderData: keepPreviousData,
        // Only an unreachable server is worth another try: a refusal will be refused again.
        retry: (failures, error) =>
          error instanceof ApiFailure && error.status === 0 && failures < 2,
      },
    },
  });
}

export function useOverview(repo: string | null) {
  return useQuery({
    queryKey: [...DATA, 'overview', repo],
    queryFn: () => getJson<Overview>('/overview', { repo }),
  });
}

/** What needs the user, with what they put away. */
export function useNeeds(enabled = true) {
  return useQuery({
    queryKey: [...DATA, 'needs'],
    queryFn: () => getJson<NeedsList>('/needs'),
    enabled,
  });
}

export function useRepos() {
  return useQuery({ queryKey: [...DATA, 'repos'], queryFn: () => getJson<RepoList>('/repos') });
}

/** The open pull requests in short, for the list to jump from. */
export function usePulls() {
  return useQuery({ queryKey: [...DATA, 'pulls'], queryFn: () => getJson<PullList>('/pulls') });
}

export function useRepo(id: string) {
  return useQuery({
    queryKey: [...DATA, 'repo', id],
    queryFn: () => getJson<RepoDetail>(`/repos/${id.split('/').map(encodeURIComponent).join('/')}`),
  });
}

export interface ActivityFilter {
  repo: string | null;
  kinds: readonly FeedKind[];
  me: boolean;
}

export function useActivity({ repo, kinds, me }: ActivityFilter) {
  return useQuery({
    queryKey: [...DATA, 'activity', repo, kinds.join(','), me],
    queryFn: () => getJson<FeedList>('/activity', { repo, kind: kinds.join(','), me, limit: 300 }),
  });
}

export function useStats() {
  return useQuery({ queryKey: [...DATA, 'stats'], queryFn: () => getJson<Stats>('/stats') });
}

/** What the coding agents are doing and have done. */
/** One week looked back on: the running one, or one a few weeks before it. */
export function useReview(back: number) {
  return useQuery({
    queryKey: [...DATA, 'review', back],
    queryFn: () => getJson<WeeklyReview>(back === 0 ? '/review' : `/review?back=${String(back)}`),
  });
}

export function useAgents() {
  return useQuery({ queryKey: [...DATA, 'agents'], queryFn: () => getJson<Agents>('/agents') });
}

/** The configuration in effect. It is read-only: a setting is changed in the file. */
export function useSettings() {
  return useQuery({
    queryKey: [...DATA, 'settings'],
    queryFn: () => getJson<Settings>('/settings'),
  });
}

/** What the sync is doing. The event stream keeps it current; this is the first read. */
export function useStatus() {
  return useQuery({ queryKey: STATUS, queryFn: () => getJson<SyncStatus>('/status') });
}

export function useMeta() {
  return useQuery({
    queryKey: ['meta'],
    queryFn: () => getJson<Meta>('/meta'),
    staleTime: Infinity,
  });
}

const SAVE_FAILED = 'Could not save that: repo-pulse is not answering.';

export interface NeedActions {
  /** Hides an item until a time. It comes back by itself. */
  snooze: (need: NeedItem, until: Date, label: string) => Promise<void>;
  /** Hides an item for as long as it stays as it is. */
  dismiss: (need: NeedItem) => Promise<void>;
  /** Brings a hidden item back. */
  restore: (id: string) => Promise<void>;
  /** Asks for a sync of everything now. */
  syncNow: () => Promise<void>;
}

/**
 * Putting an item away and bringing it back. Both only change what this
 * machine shows: nothing is sent to GitHub. Neither asks for confirmation,
 * because the toast offers to undo it.
 */
export function useNeedActions(): NeedActions {
  const client = useQueryClient();
  const refresh = () => client.invalidateQueries({ queryKey: DATA });

  const restore = async (id: string) => {
    try {
      await postJson('/needs/restore', { id });
    } catch {
      showToast({ text: SAVE_FAILED });
    }
    await refresh();
  };

  const putAway = async (need: NeedItem, body: object, said: string) => {
    // It leaves the page at once; the server's answer follows.
    client.setQueriesData<Overview>({ queryKey: [...DATA, 'overview'] }, (overview) =>
      overview === undefined
        ? overview
        : { ...overview, needs: overview.needs.filter((item) => item.id !== need.id) },
    );
    try {
      await postJson(`/needs/${'until' in body ? 'snooze' : 'dismiss'}`, body);
      showToast({ text: said, action: { label: 'Undo', run: () => void restore(need.id) } });
    } catch {
      showToast({ text: SAVE_FAILED });
    }
    await refresh();
  };

  return {
    snooze: (need, until, label) =>
      putAway(need, { id: need.id, until: until.toISOString() }, `Snoozed ${label}`),
    dismiss: (need) => putAway(need, { id: need.id }, 'Dismissed'),
    restore,
    syncNow: async () => {
      try {
        await postJson('/sync', {});
      } catch {
        showToast({ text: 'Could not start a sync: repo-pulse is not answering.' });
      }
    },
  };
}

/** The times an item can be snoozed until, from the moment the menu is opened. */
export function snoozeChoices(now: Date): { label: string; said: string; until: Date }[] {
  const at = (days: number) => {
    const day = new Date(now);
    day.setDate(day.getDate() + days);
    day.setHours(9, 0, 0, 0);
    return day;
  };
  // The Monday after today; on a Monday, the next one.
  const toMonday = ((8 - now.getDay()) % 7) + (now.getDay() === 1 ? 7 : 0);
  return [
    { label: 'Until tomorrow', said: 'until tomorrow', until: at(1) },
    { label: 'Until Monday', said: 'until Monday', until: at(toMonday) },
    { label: 'For two weeks', said: 'for two weeks', until: at(14) },
  ];
}
