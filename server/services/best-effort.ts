import * as Sentry from '@sentry/nextjs';

// Side work (storage cleanup, flagging) must never mask the real outcome; failures go to Sentry.
export async function bestEffort(cleanup: () => Promise<void>): Promise<void> {
  try {
    await cleanup();
  } catch (error) {
    Sentry.captureException(error);
  }
}
