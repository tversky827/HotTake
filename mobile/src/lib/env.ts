import { z } from 'zod';

/**
 * Public runtime configuration. EXPO_PUBLIC_* values are inlined at build
 * time by Expo. The anon key is safe to ship; the service_role key must never
 * appear in the app.
 */
const schema = z.object({
  EXPO_PUBLIC_SUPABASE_URL: z.string().url(),
  EXPO_PUBLIC_SUPABASE_ANON_KEY: z.string().min(20),
  EXPO_PUBLIC_WEB_URL: z.string().url().default('https://hottakeunfiltered.com'),
  EXPO_PUBLIC_APP_STORE_URL: z.string().url().optional(),
});

const parsed = schema.safeParse({
  EXPO_PUBLIC_SUPABASE_URL: process.env.EXPO_PUBLIC_SUPABASE_URL,
  EXPO_PUBLIC_SUPABASE_ANON_KEY: process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY,
  EXPO_PUBLIC_WEB_URL: process.env.EXPO_PUBLIC_WEB_URL || undefined,
  EXPO_PUBLIC_APP_STORE_URL: process.env.EXPO_PUBLIC_APP_STORE_URL || undefined,
});

/** False when the app was built without Supabase credentials. */
export const isConfigured = parsed.success;

export const env = {
  supabaseUrl: parsed.success ? parsed.data.EXPO_PUBLIC_SUPABASE_URL : 'https://not-configured.invalid',
  supabaseAnonKey: parsed.success ? parsed.data.EXPO_PUBLIC_SUPABASE_ANON_KEY : 'not-configured-anon-key',
  webUrl: parsed.success ? parsed.data.EXPO_PUBLIC_WEB_URL : 'https://hottakeunfiltered.com',
  appStoreUrl: parsed.success ? parsed.data.EXPO_PUBLIC_APP_STORE_URL : undefined,
};

export const configError = parsed.success ? null : parsed.error.issues.map((i) => i.path.join('.')).join(', ');
