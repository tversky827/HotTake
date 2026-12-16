import { View } from 'react-native';
import { router } from 'expo-router';
import { LoadingView, Text } from '@/components/ui';
import { colors, spacing } from '@/theme/tokens';
import { useMe } from '@/features/auth/useMe';
import { PostList } from '@/features/posts/PostList';
import { api } from '@/lib/api';
import { qk } from '@/lib/queryClient';

/** Private list of the user's own anonymous takes. Never shown to anyone else. */
export default function MyAnonymousTakes() {
  const me = useMe();
  if (!me.data) return <LoadingView />;
  const id = me.data.id;
  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <PostList
        queryKey={qk.userPosts(id, 'take', true)}
        fetchPage={(c) => api.getUserPosts(id, 'take', true, c)}
        header={
          <Text variant="caption" tone="tertiary" style={{ padding: spacing.lg }}>
            Only you can see this list. These takes never appear on your profile and other people can't tell they're yours.
          </Text>
        }
        empty={{ title: 'No anonymous takes', message: 'Choose "Anonymous" when posting to hide your identity.', actionLabel: 'Post a take', onAction: () => router.push('/compose') }}
      />
    </View>
  );
}
