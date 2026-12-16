import { useLocalSearchParams } from 'expo-router';
import { View } from 'react-native';
import { colors } from '@/theme/tokens';
import { ProfileView } from '@/features/profile/ProfileView';

export default function UserProfile() {
  const { username } = useLocalSearchParams<{ username: string }>();
  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <ProfileView username={username.toLowerCase()} />
    </View>
  );
}
