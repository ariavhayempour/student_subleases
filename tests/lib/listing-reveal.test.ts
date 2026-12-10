import { describe, expect, it } from 'vitest';
import { revealedGroups } from '@/lib/listing-reveal';

const counts = { bedrooms: 2, bathrooms: 1, roommatesCount: 0 };
const shared = { ...counts, roommatesCount: 2 };
const none = { counts: false, gender: false, room: false, amenities: false };

describe('revealedGroups', () => {
  it('reveals nothing until a property type is chosen', () => {
    expect(revealedGroups({}, false)).toEqual(none);
  });

  it('reveals the counts once the property type is chosen', () => {
    expect(revealedGroups({ type: 'house' }, false)).toEqual({ ...none, counts: true });
  });

  it('reveals gender only when bedrooms, bathrooms, and roommates are answered', () => {
    expect(revealedGroups({ type: 'house', bedrooms: 2, bathrooms: 1 }, false).gender).toBe(false);
    expect(
      revealedGroups(
        { type: 'house', bedrooms: 2, bathrooms: 1, roommatesCount: Number.NaN },
        false,
      ).gender,
    ).toBe(false);
    expect(revealedGroups({ type: 'house', ...shared }, false).gender).toBe(true);
  });

  it('never reveals gender for a whole unit with no roommates', () => {
    expect(revealedGroups({ type: 'apartment', ...counts }, false)).toEqual({
      counts: true,
      gender: false,
      room: true,
      amenities: false,
    });
    expect(revealedGroups({ type: 'apartment', ...counts }, true).gender).toBe(false);
  });

  it('waits for a gender answer before the room group in a shared place', () => {
    const base = { type: 'apartment', ...shared };
    expect(revealedGroups(base, false).room).toBe(false);
    expect(revealedGroups({ ...base, genderPreference: 'women' }, false)).toEqual({
      counts: true,
      gender: true,
      room: true,
      amenities: false,
    });
    expect(
      revealedGroups({ ...base, genderPreference: 'women', roomType: 'single' }, false),
    ).toEqual({
      counts: true,
      gender: true,
      room: true,
      amenities: true,
    });
  });

  it('reveals every group but gender when showing a whole unit', () => {
    expect(revealedGroups({}, true)).toEqual({
      counts: true,
      gender: false,
      room: true,
      amenities: true,
    });
    expect(revealedGroups({ roommatesCount: 1 }, true).gender).toBe(true);
  });
});
