import { describe, expect, it } from 'vitest';
import { stackPinsByLocation } from '@/lib/pin-stacks';

const pin = (id: string, lng: number, lat: number) => ({ id, location: { lng, lat } });

describe('stackPinsByLocation', () => {
  it('stacks pins at the same point in their original order', () => {
    const stacks = stackPinsByLocation([
      pin('a', -89.4, 43.07),
      pin('b', -89.39, 43.07),
      pin('c', -89.4, 43.07),
    ]);
    expect(stacks.map((stack) => stack.pins.map((p) => p.id))).toEqual([['a', 'c'], ['b']]);
    expect(stacks[0].location).toEqual({ lng: -89.4, lat: 43.07 });
  });

  it('treats points within rounding of a meter as the same building', () => {
    const stacks = stackPinsByLocation([pin('a', -89.400001, 43.07), pin('b', -89.400002, 43.07)]);
    expect(stacks).toHaveLength(1);
  });

  it('keeps neighbors a few meters apart separate', () => {
    const stacks = stackPinsByLocation([pin('a', -89.4, 43.07), pin('b', -89.4001, 43.07)]);
    expect(stacks).toHaveLength(2);
  });

  it('returns no stacks for no pins', () => {
    expect(stackPinsByLocation([])).toEqual([]);
  });
});
