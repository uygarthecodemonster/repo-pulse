// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderPage, screen, within } from '../test/render';
import { Block, Branches, Clones, Issues, People, PullRequests } from './blocks';
import { clone, issue, pullRequest } from './repo.test-support';

const NOW = new Date('2026-03-12T15:00:00.000Z');
const rows = () =>
  screen.getAllByRole('listitem').map((row) => row.textContent.replace(/\s+/g, ' '));

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('Block', () => {
  it('is a region named by its heading, with its count and what sits at its far end', () => {
    renderPage(
      <Block
        id="block-x"
        title="Pull requests"
        count={2}
        aside={<a href="https://example.test">More</a>}
      >
        <p>Rows</p>
      </Block>,
    );
    const block = screen.getByRole('region', { name: 'Pull requests' });
    expect(within(block).getByText('2')).toBeDefined();
    expect(within(block).getByRole('link', { name: 'More' })).toBeDefined();
  });

  it('shows no count for nothing', () => {
    renderPage(
      <Block id="block-x" title="Issues" count={0}>
        <p>Rows</p>
      </Block>,
    );
    expect(screen.queryByText('0')).toBeNull();
  });
});

describe('PullRequests', () => {
  it('says where each stands, who opened it, on which branch and how big it is', () => {
    renderPage(
      <PullRequests
        now={NOW}
        items={[
          pullRequest(913, {
            title: 'Add idempotency keys',
            checks: 'failing',
            headRef: 'feat/idempotency-keys',
            additions: 1281,
            deletions: 87,
          }),
          pullRequest(921, { author: 'dev-priya', reviewDecision: 'approved' }),
        ]}
      />,
    );
    expect(rows()[0]).toContain('#913 Add idempotency keys');
    expect(rows()[0]).toContain('Checks failing · rowan-vale · feat/idempotency-keys');
    expect(rows()[0]).toContain('+1,281 −87');
    expect(rows()[1]).toContain('Approved · dev-priya');
    const link = screen.getByRole('link', { name: '#913 Add idempotency keys' });
    expect(link.getAttribute('href')).toBe('https://github.com/tidewater/harbor-api/pull/913');
    expect(link.getAttribute('rel')).toBe('noopener noreferrer');
  });

  it('says why it is empty', () => {
    renderPage(<PullRequests now={NOW} items={[]} />);
    expect(screen.getByText('No open pull request here involves you.')).toBeDefined();
  });
});

describe('Issues', () => {
  it('lists each with its author, its labels by name and its comments', () => {
    renderPage(
      <Issues
        now={NOW}
        items={[
          issue(40, {
            title: 'Crash on an empty config file',
            labels: [
              { name: 'bug', color: 'd73a4a' },
              { name: 'good first issue', color: '7057ff' },
            ],
            commentCount: 3,
          }),
          issue(41, { commentCount: 0 }),
        ]}
      />,
    );
    expect(rows()[0]).toContain('#40 Crash on an empty config file');
    expect(rows()[0]).toContain('imani-o');
    expect(rows()[0]).toContain('bug');
    expect(rows()[0]).toContain('good first issue');
    expect(rows()[0]).toContain('3 comments');
    expect(rows()[1]).not.toContain('comment');
  });

  it('says why it is empty', () => {
    renderPage(<Issues now={NOW} items={[]} />);
    expect(screen.getByText('No open issue here involves you.')).toBeDefined();
  });
});

describe('Clones', () => {
  it('says that a clean, pushed clone is one, and offers to open it', () => {
    renderPage(<Clones now={NOW} clones={[clone()]} />);
    const row = screen.getByRole('listitem');
    expect(within(row).getByText('/home/rowan/code/harbor-api')).toBeDefined();
    expect(row.textContent).toContain('main → origin/main');
    expect(row.textContent).toContain('Clean and pushed');
    expect(within(row).getByRole('link', { name: 'Open in editor' }).getAttribute('href')).toBe(
      'vscode://file//home/rowan/code/harbor-api',
    );
    expect(within(row).getByRole('button', { name: 'Copy path' })).toBeDefined();
  });

  it('names what is not saved anywhere else', () => {
    renderPage(
      <Clones
        now={NOW}
        clones={[
          clone({
            path: 'C:\\Code\\harbor api',
            branch: null,
            upstream: null,
            changed: 4,
            untracked: 2,
            unpushedBranches: ['feat/csv-import', 'spike/ofx'],
            hasRemote: false,
            lastCommitAt: null,
          }),
        ]}
      />,
    );
    const text = screen.getByRole('listitem').textContent;
    expect(text).toContain('Detached · no upstream');
    expect(text).toContain('4 changed, 2 untracked');
    expect(text).toContain('feat/csv-import, spike/ofx');
    expect(text).toContain('None. Nothing here is backed up.');
    expect(text).not.toContain('Last commit');
    expect(screen.getByRole('link', { name: 'Open in editor' }).getAttribute('href')).toBe(
      'vscode://file/C:/Code/harbor%20api',
    );
  });

  it('does not call a clone pushed while a branch exists only in it', () => {
    renderPage(<Clones now={NOW} clones={[clone({ unpushedBranches: ['feat/csv-import'] })]} />);
    const text = screen.getByRole('listitem').textContent;
    expect(text).toContain('Nothing uncommitted');
    expect(text).not.toContain('pushed');
  });

  it('says why it is empty', () => {
    renderPage(<Clones now={NOW} clones={[]} />);
    expect(screen.getByText(/No clone of this repository was found/)).toBeDefined();
  });
});

describe('Branches', () => {
  it('says what is known of each branch, and links its pull request', () => {
    renderPage(
      <Branches
        branches={[
          { name: 'feat/csv-import', checkedOut: true, localOnly: true, pullRequest: null },
          {
            name: 'feat/retry',
            checkedOut: false,
            localOnly: false,
            pullRequest: {
              number: 921,
              url: 'https://github.com/tidewater/harbor-api/pull/921',
              title: 'Retry',
            },
          },
        ]}
      />,
    );
    expect(rows()[0]).toBe('feat/csv-importchecked out, only on this machine');
    expect(rows()[1]).toBe('feat/retry#921');
    expect(screen.getByRole('link', { name: '#921' }).getAttribute('title')).toBe('Retry');
  });

  it('says why it is empty', () => {
    renderPage(<Branches branches={[]} />);
    expect(screen.getByText(/No branch is checked out on this machine/)).toBeDefined();
  });
});

describe('People', () => {
  it('lists the most active eight, each with a count', () => {
    const people = Array.from({ length: 10 }, (_, index) => ({
      login: `person-${index}`,
      count: 10 - index,
      lastAt: '2026-03-12T10:00:00.000Z',
    }));
    renderPage(<People now={NOW} people={people} />);
    expect(rows()).toHaveLength(8);
    expect(rows()[0]).toBe('person-0105h');
  });

  it('says why it is empty', () => {
    renderPage(<People now={NOW} people={[]} />);
    expect(screen.getByText('Nothing has happened here lately.')).toBeDefined();
  });
});
