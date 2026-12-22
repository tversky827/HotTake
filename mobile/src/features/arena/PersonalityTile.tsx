import { memo } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import { Image } from 'expo-image';
import { Avatar, Text } from '@/components/ui';
import { colors, radii, spacing } from '@/theme/tokens';
import type { PersonalityListItem } from '@/lib/api/types';
import { compactNumber } from '@/lib/format';
import { storageUrl } from '@/lib/supabase';
import { PersonalityBadge } from './PersonalityBadge';

/** Card in the "Trending personalities" rail. */
export const PersonalityTile = memo(function PersonalityTile({ p, rank }: { p: PersonalityListItem; rank?: number }) {
  const cover = storageUrl('post-images', p.cover_path);
  return (
    <Pressable
      testID="personality-tile"
      onPress={() => router.push(`/user/${p.username}`)}
      style={({ pressed }) => [styles.tile, pressed && { opacity: 0.8 }]}
      accessibilityRole="button"
      accessibilityLabel={`${p.display_name ?? p.username}, ${p.public_role ?? 'Verified Personality'}`}
    >
      <View style={styles.cover}>
        {cover ? <Image source={{ uri: cover }} style={StyleSheet.absoluteFill} contentFit="cover" /> : null}
        {rank ? (
          <Text variant="micro" style={styles.rank}>
            #{rank}
          </Text>
        ) : null}
      </View>
      <View style={styles.avatar}>
        <Avatar path={p.avatar_path} name={p.display_name ?? p.username} size={48} />
      </View>
      <View style={styles.body}>
        <View style={styles.nameRow}>
          <Text variant="bodyStrong" numberOfLines={1} style={{ flexShrink: 1 }}>
            {p.display_name ?? p.username}
          </Text>
          <PersonalityBadge size={12} />
        </View>
        <Text variant="caption" tone="secondary" numberOfLines={1}>
          {p.public_role ?? `@${p.username}`}
        </Text>
        <Text variant="micro" tone="tertiary">
          {compactNumber(p.follower_count)} FOLLOWERS · {compactNumber(p.take_count)} TAKES
        </Text>
      </View>
    </Pressable>
  );
});

const styles = StyleSheet.create({
  tile: { width: 168, borderRadius: radii.lg, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, overflow: 'hidden' },
  cover: { height: 56, backgroundColor: colors.surfaceAlt },
  rank: { position: 'absolute', top: spacing.xs, right: spacing.sm, color: colors.text },
  avatar: { marginTop: -24, marginLeft: spacing.md, borderRadius: 26, borderWidth: 2, borderColor: colors.surface, alignSelf: 'flex-start' },
  body: { padding: spacing.md, paddingTop: spacing.xs, gap: 2 },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: 3 },
});
