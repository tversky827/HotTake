import * as SecureStore from 'expo-secure-store';

/**
 * Supabase auth storage adapter backed by the iOS Keychain / Android Keystore.
 * SecureStore values are limited to ~2KB, and Supabase sessions can be larger,
 * so values are transparently split into chunks.
 */
const CHUNK = 1800;
const countKey = (key: string) => `${key}.__chunks`;
const chunkKey = (key: string, i: number) => `${key}.__${i}`;
// SecureStore keys may only contain alphanumerics, ".", "-", "_"
const safe = (key: string) => key.replace(/[^A-Za-z0-9._-]/g, '_');

export const secureStorage = {
  async getItem(rawKey: string): Promise<string | null> {
    const key = safe(rawKey);
    const count = await SecureStore.getItemAsync(countKey(key));
    if (!count) return null;
    const n = Number(count);
    const parts: string[] = [];
    for (let i = 0; i < n; i++) {
      const part = await SecureStore.getItemAsync(chunkKey(key, i));
      if (part == null) return null; // partial write — treat as missing
      parts.push(part);
    }
    return parts.join('');
  },

  async setItem(rawKey: string, value: string): Promise<void> {
    const key = safe(rawKey);
    await secureStorage.removeItem(rawKey);
    const n = Math.max(1, Math.ceil(value.length / CHUNK));
    for (let i = 0; i < n; i++) {
      await SecureStore.setItemAsync(chunkKey(key, i), value.slice(i * CHUNK, (i + 1) * CHUNK));
    }
    await SecureStore.setItemAsync(countKey(key), String(n));
  },

  async removeItem(rawKey: string): Promise<void> {
    const key = safe(rawKey);
    const count = await SecureStore.getItemAsync(countKey(key));
    const n = count ? Number(count) : 0;
    await SecureStore.deleteItemAsync(countKey(key));
    for (let i = 0; i < n; i++) {
      await SecureStore.deleteItemAsync(chunkKey(key, i));
    }
  },
};
