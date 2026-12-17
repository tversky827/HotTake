import * as ImagePicker from 'expo-image-picker';
import * as Crypto from 'expo-crypto';
import { supabase } from './supabase';

export type PickedImage = { uri: string; mimeType: string; width: number; height: number };

/** Opens the photo library. Square crop for avatars. Returns null if cancelled. */
export async function pickImage(opts: { square?: boolean } = {}): Promise<PickedImage | null> {
  const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
  if (!perm.granted) throw new Error('Photo access is needed to choose a picture. You can enable it in Settings.');
  const res = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ['images'],
    allowsEditing: !!opts.square,
    aspect: opts.square ? [1, 1] : undefined,
    quality: 0.7,
    exif: false,
  });
  if (res.canceled || !res.assets[0]) return null;
  const a = res.assets[0];
  return { uri: a.uri, mimeType: a.mimeType ?? 'image/jpeg', width: a.width, height: a.height };
}

const ext = (mime: string) => (mime.includes('png') ? 'png' : mime.includes('webp') ? 'webp' : 'jpg');

/**
 * Uploads to `<bucket>/<userId>/<random>.<ext>` (storage RLS only allows a
 * user's own folder). Returns the object path to save via RPC.
 */
export async function uploadUserImage(bucket: 'avatars' | 'post-images', userId: string, img: PickedImage): Promise<string> {
  const path = `${userId}/${Crypto.randomUUID()}.${ext(img.mimeType)}`;
  const body = await (await fetch(img.uri)).arrayBuffer();
  const { error } = await supabase.storage.from(bucket).upload(path, body, { contentType: img.mimeType, upsert: false });
  if (error) throw error;
  return path;
}

/**
 * Uploads an image for an ANONYMOUS take via the `upload-anon-image` Edge
 * Function, which stores it under a random path (no user id in the URL) and
 * records ownership server-side. Returns the path to pass to create_post.
 */
export async function uploadAnonImage(img: PickedImage): Promise<string> {
  const form = new FormData();
  // React Native's FormData accepts { uri, name, type } file descriptors.
  form.append('file', { uri: img.uri, name: `image.${ext(img.mimeType)}`, type: img.mimeType } as unknown as Blob);
  const { data, error } = await supabase.functions.invoke<{ path?: string; error?: string }>('upload-anon-image', { body: form });
  if (error) throw error;
  if (!data?.path) throw new Error(data?.error === 'rate_limited' ? 'Too many image uploads. Try again later.' : "Couldn't upload the image.");
  return data.path;
}

