import { Pressable, StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { Ionicons } from '@expo/vector-icons';
import { Text } from '@/components/ui';
import { colors, radii, spacing } from '@/theme/tokens';
import { api } from '@/lib/api';
import { qk } from '@/lib/queryClient';

/** Compact entry to today's debate at the top of the For You feed. Renders nothing if there isn't one. */
export function DailyDebateBanner() {
  const q = useQuery({ queryKey: qk.dailyDebate, queryFn: api.getDailyDebate, staleTime: 5 * 60_000 });
  const d = q.data;
  if (!d) return null;
  return (
    <Pressable style={styles.wrap} onPress={() => router.push('/debate')} accessibilityRole="button" accessibilityLabel={`Daily Debate: ${d.question}`}>
      <Ionicons name="megaphone" size={20} color={colors.accent} />
      <View style={{ flex: 1, gap: 2 }}>
        <Text variant="micro" tone="accent">
          DAILY DEBATE{d.is_sponsored && d.sponsor_name ? ` · SPONSORED BY ${d.sponsor_name.toUpperCase()}` : ''}
        </Text>
        <Text variant="bodyStrong" numberOfLines={2}>
          {d.question}
        </Text>
      </View>
      <Text variant="caption" tone={d.my_post_id ? 'tertiary' : 'accent'} style={{ fontWeight: '700' }}>
        {d.my_post_id ? 'Answered' : 'Take a side'}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  wrap: {
    flexDirection: 'row', alignItems: 'center', gap: spacing.md,
    margin: spacing.lg, marginBottom: spacing.sm, padding: spacing.md,
    borderRadius: radii.lg, backgroundColor: colors.accentMuted,
  },
});
