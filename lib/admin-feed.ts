export const FEED_WINDOWS = ['24h', '7d', 'all'] as const;
export type FeedWindow = (typeof FEED_WINDOWS)[number];

export const FEED_WINDOW_LABELS: Record<FeedWindow, string> = {
  '24h': 'Last 24 hours',
  '7d': 'Last 7 days',
  all: 'All time',
};

export const FEED_WINDOW_MS: Record<Exclude<FeedWindow, 'all'>, number> = {
  '24h': 86_400_000,
  '7d': 7 * 86_400_000,
};

export const FEED_EMPTY: Record<FeedWindow, string> = {
  '24h': 'No messages in the last 24 hours.',
  '7d': 'No messages in the last 7 days.',
  all: 'No messages yet.',
};

export const FEED_PAGE_SIZE = 100;
export const TOP_SENDERS_LIMIT = 10;
export const NEW_ACCOUNT_MS = 7 * 86_400_000;

export function isNewAccount(createdAt: Date, now: Date = new Date()): boolean {
  return now.getTime() - createdAt.getTime() < NEW_ACCOUNT_MS;
}
