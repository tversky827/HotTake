import { useRef, useState } from 'react';
import { Alert, View, type HostInstance } from 'react-native';
import { captureRef } from 'react-native-view-shot';
import * as Sharing from 'expo-sharing';
import * as Clipboard from 'expo-clipboard';
import { Ionicons } from '@expo/vector-icons';
import { Button, Sheet, SheetAction } from '@/components/ui';
import { colors, spacing } from '@/theme/tokens';
import type { PostCard } from '@/lib/api/types';
import { api } from '@/lib/api';
import { env } from '@/lib/env';
import { takeUrl } from '@/lib/links';
import { track } from '@/lib/analytics';
import { haptics } from '@/lib/haptics';
import { ShareCard } from './ShareCard';
import { shareTake } from './share';

const host = (() => {
  try {
    return new URL(env.webUrl).host;
  } catch {
    return 'hottakeunfiltered.com';
  }
})();

/** Share options for a take: Stories-sized image card, link, or copy link. */
export function ShareSheet({ post, visible, onClose }: { post: PostCard; visible: boolean; onClose: () => void }) {
  const cardRef = useRef<HostInstance>(null);
  const [busy, setBusy] = useState(false);

  const shareImage = async () => {
    if (!cardRef.current || busy) return;
    setBusy(true);
    try {
      const uri = await captureRef(cardRef, { format: 'png', quality: 1, width: 1080, height: 1920, result: 'tmpfile' });
      if (!(await Sharing.isAvailableAsync())) throw new Error('Sharing is not available on this device.');
      await Sharing.shareAsync(uri, { mimeType: 'image/png', UTI: 'public.png', dialogTitle: 'Share this take' });
      track('share_card', { post_id: post.id });
      api.recordShare(post.id, 'image_card').catch(() => {});
      onClose();
    } catch (e) {
      Alert.alert("Couldn't create the image", e instanceof Error ? e.message : undefined);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Sheet visible={visible} onClose={onClose} title="Share">
      <View style={{ alignItems: 'center', paddingVertical: spacing.md }}>
        <ShareCard ref={cardRef} post={post} host={host} />
      </View>
      <View style={{ paddingHorizontal: spacing.lg, paddingBottom: spacing.sm }}>
        <Button label="Share image" icon={<Ionicons name="image-outline" size={18} color={colors.onAccent} />} loading={busy} onPress={shareImage} />
      </View>
      <SheetAction
        label="Share link"
        icon={<Ionicons name="share-outline" size={20} color={colors.text} />}
        onPress={() => {
          onClose();
          shareTake(post).catch(() => {});
        }}
      />
      <SheetAction
        label="Copy link"
        icon={<Ionicons name="link-outline" size={20} color={colors.text} />}
        onPress={async () => {
          await Clipboard.setStringAsync(takeUrl(post.id));
          haptics.success();
          track('share', { post_id: post.id, channel: 'copy_link' });
          api.recordShare(post.id, 'copy_link').catch(() => {});
          onClose();
        }}
      />
    </Sheet>
  );
}
