// @vitest-environment jsdom
import { renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { useArrivals } from './arrivals';

describe('useArrivals', () => {
  const list = (first: string[]) =>
    renderHook(({ ids }: { ids: string[] }) => [...useArrivals(ids)], {
      initialProps: { ids: first },
    });

  it('counts nothing as new when the list is first shown', () => {
    expect(list(['a', 'b']).result.current).toEqual([]);
  });

  it('names what came in, until the list changes again', () => {
    const { result, rerender } = list(['a', 'b']);
    rerender({ ids: ['c', 'a', 'b'] });
    expect(result.current).toEqual(['c']);
    // The same list again, as after any other render of the page.
    rerender({ ids: ['c', 'a', 'b'] });
    expect(result.current).toEqual(['c']);
    rerender({ ids: ['c', 'a', 'b', 'd'] });
    expect(result.current).toEqual(['d']);
  });

  it('counts nothing as new when something left or the order changed', () => {
    const { result, rerender } = list(['a', 'b', 'c']);
    rerender({ ids: ['b', 'a'] });
    expect(result.current).toEqual([]);
  });

  it('counts what left and came back as new', () => {
    const { result, rerender } = list(['a', 'b']);
    rerender({ ids: ['a'] });
    rerender({ ids: ['a', 'b'] });
    expect(result.current).toEqual(['b']);
  });
});
