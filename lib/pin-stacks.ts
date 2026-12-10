import type { LngLat } from '@/lib/validation/listing';

export type PinStack<T> = { location: LngLat; pins: T[] };

// Five decimals is about a meter, so listings geocoded to one building share a key.
function locationKey({ lng, lat }: LngLat): string {
  return `${lng.toFixed(5)},${lat.toFixed(5)}`;
}

export function stackPinsByLocation<T extends { location: LngLat }>(pins: T[]): PinStack<T>[] {
  const stacks = new Map<string, PinStack<T>>();
  for (const pin of pins) {
    const key = locationKey(pin.location);
    const stack = stacks.get(key);
    if (stack) stack.pins.push(pin);
    else stacks.set(key, { location: pin.location, pins: [pin] });
  }
  return [...stacks.values()];
}
