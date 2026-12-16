import * as SecureStore from 'expo-secure-store';
import * as Crypto from 'expo-crypto';
import { api } from '@/lib/api';

const KEY = 'hottake.install_id';
let done = false;

/**
 * Registers a random per-install identifier (stored in the Keychain, so it
 * survives reinstalls on iOS). The server stores only a salted hash; it's
 * used to detect ban evasion. Never uses IDFA or other tracking identifiers.
 */
export async function registerDeviceOnce() {
  if (done) return;
  done = true;
  try {
    let id = await SecureStore.getItemAsync(KEY);
    if (!id) {
      id = `${Crypto.randomUUID()}-${Crypto.randomUUID()}`;
      await SecureStore.setItemAsync(KEY, id);
    }
    await api.registerDevice(id);
  } catch {
    done = false;
  }
}
