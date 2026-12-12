import { describe, expect, it } from 'vitest';
import { APP_NAME, DEFAULT_PORT } from './index.js';

describe('shared constants', () => {
  it('names the product and its fixed port', () => {
    expect(APP_NAME).toBe('repo-pulse');
    expect(DEFAULT_PORT).toBe(4242);
  });
});
