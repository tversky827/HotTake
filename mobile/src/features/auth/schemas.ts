import { z } from 'zod';

export const emailSchema = z.string().trim().toLowerCase().email('Enter a valid email address.');

export const passwordSchema = z
  .string()
  .min(8, 'Use at least 8 characters.')
  .max(72, 'Use at most 72 characters.')
  .regex(/[A-Za-z]/, 'Include at least one letter.')
  .regex(/[0-9]/, 'Include at least one number.');

export const signInSchema = z.object({ email: emailSchema, password: z.string().min(1, 'Enter your password.') });
export const signUpSchema = z.object({ email: emailSchema, password: passwordSchema });
export const forgotSchema = z.object({ email: emailSchema });
export const resetSchema = z
  .object({ password: passwordSchema, confirm: z.string() })
  .refine((v) => v.password === v.confirm, { message: "Passwords don't match.", path: ['confirm'] });

export const USERNAME_RE = /^[a-z0-9_]{3,20}$/;

export const profileSchema = z.object({
  username: z
    .string()
    .trim()
    .toLowerCase()
    .regex(USERNAME_RE, 'Use 3–20 lowercase letters, numbers or underscores.'),
  displayName: z.string().trim().min(1, 'Add a display name.').max(40, 'Keep it under 40 characters.'),
  bio: z.string().trim().max(160, 'Keep it under 160 characters.').optional().or(z.literal('')),
});

export type SignInValues = z.infer<typeof signInSchema>;
export type SignUpValues = z.infer<typeof signUpSchema>;
export type ProfileValues = z.infer<typeof profileSchema>;

// ---- Battles ------------------------------------------------------------------
export const battleSchema = z.object({
  topic: z.string().trim().min(5, 'At least 5 characters.').max(140, 'Keep the topic under 140 characters.'),
  body: z.string().trim().min(1, 'Make your case.').max(500, 'Keep it under 500 characters.'),
  opponent: z
    .string()
    .trim()
    .transform((s) => s.replace(/^@/, '').toLowerCase())
    .refine((s) => s === '' || /^[a-z0-9_]{3,20}$/.test(s), 'Enter a valid username, or leave it blank.'),
  votingHours: z.union([z.literal(6), z.literal(24), z.literal(72)]),
});
export type BattleForm = z.input<typeof battleSchema>;

export const joinBattleSchema = z.object({
  body: z.string().trim().min(1, 'Make your case.').max(500, 'Keep it under 500 characters.'),
});

// ---- The Arena ----------------------------------------------------------------
const httpsLink = z
  .string()
  .trim()
  .refine((s) => s === '' || /^https:\/\/[^\s/]+\.[^\s]{2,}$/i.test(s), 'Use a full https:// address.')
  .refine((s) => s.length <= 300, 'That link is too long.');

export const personalityProfileSchema = z.object({
  publicRole: z.string().trim().min(2, 'Add your public role.').max(80, 'Keep it under 80 characters.'),
  affiliation: z.string().trim().max(80, 'Keep it under 80 characters.'),
  links: z.array(httpsLink).max(5),
  categoryIds: z.array(z.number()).min(1, 'Pick at least one category.').max(5, 'Pick up to 5 categories.'),
});
export type PersonalityProfileForm = z.input<typeof personalityProfileSchema>;

export const personalityApplicationSchema = personalityProfileSchema.extend({
  evidence: z
    .string()
    .trim()
    .min(10, 'Tell us how we can confirm it’s really you.')
    .max(1000, 'Keep it under 1,000 characters.'),
});
export type PersonalityApplicationForm = z.input<typeof personalityApplicationSchema>;

export const debateSchema = z.object({
  topic: z.string().trim().min(5, 'At least 5 characters.').max(140, 'Keep the topic under 140 characters.'),
  position: z.string().trim().min(2, 'State your side.').max(200, 'Keep it under 200 characters.'),
  opponentId: z.string().min(1, 'Pick an opponent.'),
  categoryId: z.number({ message: 'Pick a category.' }),
  subcategoryId: z.number().nullable(),
  includeFinals: z.boolean(),
  votingHours: z.union([z.literal(24), z.literal(48), z.literal(72)]),
});
export type DebateForm = z.input<typeof debateSchema>;
