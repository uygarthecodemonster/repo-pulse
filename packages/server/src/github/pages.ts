export interface PageInfo {
  hasNextPage: boolean;
  endCursor: string | null;
}

/** A safety stop: 100 pages of 50 is more than one person works on. */
export const MAX_PAGES = 100;

/** Calls `fetchPage` with each cursor in turn until GitHub says there are no more pages. */
export async function eachPage(
  fetchPage: (cursor: string | null) => Promise<PageInfo>,
): Promise<void> {
  let cursor: string | null = null;
  for (let page = 0; page < MAX_PAGES; page++) {
    const info = await fetchPage(cursor);
    if (!info.hasNextPage || info.endCursor === null) return;
    cursor = info.endCursor;
  }
}
