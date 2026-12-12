import { cleanup, render } from '@testing-library/react';
import { afterEach } from 'vitest';

// Each test starts from an empty page.
afterEach(cleanup);

export { render };
export { screen, within } from '@testing-library/react';
