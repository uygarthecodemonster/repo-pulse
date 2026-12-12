import type { RunNode } from './ci-runs.js';

/** A workflow run the way GitHub returns it. Every name here is invented. */
export function runNode(changes: Partial<RunNode> = {}): RunNode {
  return {
    id: 9001,
    name: 'CI',
    head_branch: 'main',
    event: 'push',
    status: 'completed',
    conclusion: 'success',
    html_url: 'https://github.com/rowan-vale/atlas-cli/actions/runs/9001',
    created_at: '2026-03-09T09:00:00Z',
    updated_at: '2026-03-09T09:04:30Z',
    run_started_at: '2026-03-09T09:00:10Z',
    actor: { login: 'rowan-vale' },
    ...changes,
  };
}
