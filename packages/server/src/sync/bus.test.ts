import { describe, expect, it } from 'vitest';
import { Bus } from './bus.js';

describe('Bus', () => {
  it('passes a value to every listener until it stops listening', () => {
    const bus = new Bus<number>();
    const seen: string[] = [];
    const stopA = bus.subscribe((value) => seen.push(`a${String(value)}`));
    bus.subscribe((value) => seen.push(`b${String(value)}`));
    expect(bus.size).toBe(2);

    bus.publish(1);
    stopA();
    stopA();
    bus.publish(2);
    expect(seen).toEqual(['a1', 'b1', 'b2']);
    expect(bus.size).toBe(1);
  });

  it('keeps going when a listener throws', () => {
    const bus = new Bus<number>();
    const seen: number[] = [];
    bus.subscribe(() => {
      throw new Error('broken listener');
    });
    bus.subscribe((value) => seen.push(value));
    bus.publish(7);
    expect(seen).toEqual([7]);
  });

  it('lets a listener stop itself while a value is being passed on', () => {
    const bus = new Bus<number>();
    const seen: number[] = [];
    const stop = bus.subscribe((value) => {
      seen.push(value);
      stop();
    });
    bus.subscribe((value) => seen.push(value * 10));
    bus.publish(1);
    bus.publish(2);
    expect(seen).toEqual([1, 10, 20]);
  });
});
