import type { SiteConfig } from './render.ts';

declare const process: { env: Record<string, string | undefined> };

export const env = (k: string) => process.env[k] ?? '';

export function siteConfig(req: Request): SiteConfig {
  return {
    origin: env('SITE_ORIGIN') || new URL(req.url).origin,
    appStoreUrl: env('APP_STORE_URL'),
    appScheme: 'hottake',
  };
}
