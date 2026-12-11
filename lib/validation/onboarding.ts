import { z } from 'zod';

export const onboardingSchema = z.object({
  homeSchoolId: z.uuid('Choose your school'),
});

export type OnboardingInput = z.infer<typeof onboardingSchema>;

// The school-email path takes no input: the school comes from the verified Clerk address.
export const schoolEmailOnboardingSchema = z.object({}).strict();
