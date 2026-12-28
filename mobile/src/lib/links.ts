import { env } from './env';

/** Public URLs for legal pages, support, and shareable deep links. */
export const SUPPORT_EMAIL = 'support@hottakeunfiltered.com';
export const legalUrls = {
  guidelines: `${env.webUrl}/guidelines`,
  terms: `${env.webUrl}/terms`,
  privacy: `${env.webUrl}/privacy`,
};

/** Universal link for a take: opens the app if installed, else the web fallback / App Store. */
export const takeUrl = (postId: string) => `${env.webUrl}/t/${postId}`;
export const profileUrl = (username: string) => `${env.webUrl}/u/${username}`;
export const debateUrl = (debateId: string) => `${env.webUrl}/d/${debateId}`;
