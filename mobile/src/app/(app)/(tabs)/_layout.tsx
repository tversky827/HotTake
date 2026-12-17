import { Pressable, StyleSheet, View, type ColorValue } from 'react-native';
import { Tabs } from 'expo-router/tabs';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useQuery } from '@tanstack/react-query';
import { colors } from '@/theme/tokens';
import { api } from '@/lib/api';
import { qk } from '@/lib/queryClient';
import { haptics } from '@/lib/haptics';

type IconName = keyof typeof Ionicons.glyphMap;
const icon = (active: IconName, inactive: IconName) =>
  function TabIcon({ focused, color }: { focused: boolean; color: ColorValue }) {
    return <Ionicons name={focused ? active : inactive} size={25} color={color as string} />;
  };

export default function TabsLayout() {
  const unread = useQuery({ queryKey: qk.unread, queryFn: api.getUnreadCount, refetchInterval: 60_000 });

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarShowLabel: false,
        tabBarActiveTintColor: colors.text,
        tabBarInactiveTintColor: colors.textTertiary,
        tabBarStyle: { backgroundColor: colors.bg, borderTopColor: colors.border, borderTopWidth: StyleSheet.hairlineWidth },
        // Screens stay mounted, so scroll positions survive tab switches.
        lazy: true,
      }}
    >
      <Tabs.Screen name="index" options={{ title: 'Home', tabBarButtonTestID: 'tab-home', tabBarIcon: icon('flame', 'flame-outline'), tabBarAccessibilityLabel: 'Home' }} />
      <Tabs.Screen name="discover" options={{ title: 'Discover', tabBarButtonTestID: 'tab-discover', tabBarIcon: icon('compass', 'compass-outline'), tabBarAccessibilityLabel: 'Discover' }} />
      <Tabs.Screen
        name="create"
        options={{
          title: 'Create',
          tabBarAccessibilityLabel: 'Post a take',
          tabBarButton: () => (
            <View style={styles.createWrap}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Post a take"
                testID="tab-create"
                onPress={() => {
                  haptics.light();
                  router.push('/compose');
                }}
                style={({ pressed }) => [styles.create, pressed && { backgroundColor: colors.accentPressed, transform: [{ scale: 0.95 }] }]}
              >
                <Ionicons name="add" size={28} color={colors.onAccent} />
              </Pressable>
            </View>
          ),
        }}
      />
      <Tabs.Screen
        name="notifications"
        options={{
          title: 'Notifications',
          tabBarIcon: icon('notifications', 'notifications-outline'),
          tabBarBadge: unread.data ? (unread.data > 99 ? '99+' : unread.data) : undefined,
          tabBarBadgeStyle: { backgroundColor: colors.accent, color: colors.onAccent, fontSize: 11 },
          tabBarAccessibilityLabel: 'Notifications',
        }}
      />
      <Tabs.Screen name="profile" options={{ title: 'Profile', tabBarButtonTestID: 'tab-profile', tabBarIcon: icon('person', 'person-outline'), tabBarAccessibilityLabel: 'Profile' }} />
    </Tabs>
  );
}

const styles = StyleSheet.create({
  createWrap: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  create: {
    width: 52,
    height: 38,
    borderRadius: 12,
    backgroundColor: colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
