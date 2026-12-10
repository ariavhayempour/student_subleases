import { hasRoommates } from './listing-rules';

export type RevealValues = {
  type?: string;
  bedrooms?: number;
  bathrooms?: number;
  roommatesCount?: number;
  genderPreference?: string;
  roomType?: string;
};

export type RevealedGroups = {
  counts: boolean;
  gender: boolean;
  room: boolean;
  amenities: boolean;
};

const isCount = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value);

// Fair housing law allows a gender preference only for shared living, so it shows only with roommates.
export function revealedGroups(values: RevealValues, showAll: boolean): RevealedGroups {
  const shared = isCount(values.roommatesCount) && hasRoommates(values.roommatesCount);
  if (showAll) return { counts: true, gender: shared, room: true, amenities: true };
  const counts = Boolean(values.type);
  const answered =
    counts && [values.bedrooms, values.bathrooms, values.roommatesCount].every(isCount);
  const gender = answered && shared;
  const room = answered && (!shared || Boolean(values.genderPreference));
  const amenities = room && Boolean(values.roomType);
  return { counts, gender, room, amenities };
}
