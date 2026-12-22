import { useState } from 'react';
import { Alert, Linking, ScrollView, View } from 'react-native';
import { router } from 'expo-router';
import Constants from 'expo-constants';
import { Text } from '@/components/ui';
import { colors, spacing } from '@/theme/tokens';
import { Row, Section, ToggleRow } from '@/features/settings/Rows';
import { useMyPersonalityStatus } from '@/features/arena/hooks';
import { useSettings, useUpdateSettings } from '@/features/settings/useSettings';
import { useMe } from '@/features/auth/useMe';
import { deleteAccount, isAppleCancel, sendPasswordReset, signOut } from '@/features/auth/authApi';
import { useAuthStore } from '@/features/auth/authStore';
import { legalUrls, SUPPORT_EMAIL } from '@/lib/links';
import { errorMessage } from '@/lib/errors';

export default function Settings() {
  const me = useMe();
  const settings = useSettings();
  const update = useUpdateSettings();
  const email = useAuthStore((s) => s.session?.user.email);
  const provider = useAuthStore((s) => s.session?.user.app_metadata?.provider);
  const isAppleUser = useAuthStore((s) => ((s.session?.user.app_metadata?.providers as string[] | undefined) ?? []).includes('apple'));
  const [deleting, setDeleting] = useState(false);

  const confirmDelete = () =>
    Alert.alert(
      'Delete your account?',
      'This permanently deletes your profile, takes (including anonymous ones), comments, ratings and follows. This cannot be undone.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete account',
          style: 'destructive',
          onPress: async () => {
            setDeleting(true);
            try {
              await deleteAccount({ viaApple: provider === 'apple' || isAppleUser });
            } catch (e) {
              setDeleting(false);
              if (isAppleCancel(e)) return;
              Alert.alert("Couldn't delete account", `${errorMessage(e)}\n\nYou can also email ${SUPPORT_EMAIL}.`);
            }
          },
        },
      ],
    );

  return (
    <ScrollView style={{ flex: 1, backgroundColor: colors.bg }} contentContainerStyle={{ padding: spacing.lg }}>
      <Section title="Account">
        <Row icon="person-outline" label="Edit profile" onPress={() => router.push('/settings/edit-profile')} />
        <Row icon="at" label="Username" value={me.data?.username ? `@${me.data.username}` : undefined} onPress={() => router.push('/settings/edit-profile')} />
        <Row icon="mail-outline" label="Email" value={email ?? (provider === 'apple' ? 'Sign in with Apple' : undefined)} />
        {provider !== 'apple' && email ? (
          <Row
            icon="key-outline"
            label="Change password"
            onPress={() =>
              sendPasswordReset(email)
                .then(() => Alert.alert('Check your email', 'We sent you a link to set a new password.'))
                .catch((e) => Alert.alert('Something went wrong', errorMessage(e)))
            }
          />
        ) : null}
      </Section>

      <Section title="Posting">
        <ToggleRow
          label="Post anonymously by default"
          description="You can still switch per take. Anonymous takes follow the same rules."
          value={settings.data?.default_post_visibility === 'anonymous'}
          onChange={(v) => update.mutate({ default_post_visibility: v ? 'anonymous' : 'public' })}
        />
        <Row icon="eye-off-outline" label="Your anonymous takes" onPress={() => router.push('/settings/anonymous')} />
      </Section>

      <ArenaSection />

      <Section title="Notifications & privacy">
        <Row icon="notifications-outline" label="Notification preferences" onPress={() => router.push('/settings/notifications')} />
        <Row icon="ban-outline" label="Blocked & muted accounts" onPress={() => router.push('/settings/people')} />
        <ToggleRow
          label="Share usage analytics"
          description="Anonymous product usage that helps us improve Hot Take. Never sold or shared."
          value={settings.data?.analytics_opt_in ?? true}
          onChange={(v) => update.mutate({ analytics_opt_in: v })}
        />
      </Section>

      <Section title="About">
        <Row icon="shield-checkmark-outline" label="Community Guidelines" onPress={() => Linking.openURL(legalUrls.guidelines)} />
        <Row icon="document-text-outline" label="Terms of Service" onPress={() => Linking.openURL(legalUrls.terms)} />
        <Row icon="lock-closed-outline" label="Privacy Policy" onPress={() => Linking.openURL(legalUrls.privacy)} />
        <Row icon="help-buoy-outline" label="Contact support" onPress={() => Linking.openURL(`mailto:${SUPPORT_EMAIL}`)} />
      </Section>

      <Section>
        <Row testID="settings-logout" icon="log-out-outline" label="Log out" onPress={() => Alert.alert('Log out?', undefined, [{ text: 'Cancel', style: 'cancel' }, { text: 'Log out', onPress: () => void signOut() }])} />
        <Row testID="settings-delete-account" icon="trash-outline" label={deleting ? 'Deleting…' : 'Delete account'} destructive onPress={deleting ? undefined : confirmDelete} />
      </Section>

      <View style={{ alignItems: 'center', paddingBottom: spacing.huge }}>
        <Text variant="caption" tone="tertiary">
          Hot Take {Constants.expoConfig?.version}
        </Text>
      </View>
    </ScrollView>
  );
}

/** Verified Personality status and tools. */
function ArenaSection() {
  const status = useMyPersonalityStatus();
  const s = status.data;
  return (
    <Section title="The Arena">
      {s?.is_personality ? (
        <>
          <Row icon="mic-circle-outline" label="Arena profile" value="Verified Personality" onPress={() => router.push('/arena/edit')} />
          <Row icon="stats-chart-outline" label="Your analytics" onPress={() => router.push('/arena/analytics')} />
          <Row icon="chatbubbles-outline" label="Debates & invitations" onPress={() => router.push('/arena/debates')} />
        </>
      ) : (
        <Row
          icon="mic-circle-outline"
          label="Become a Verified Personality"
          value={s?.application_status === 'pending' ? 'In review' : s?.application_status === 'rejected' ? 'Not approved' : undefined}
          onPress={() => router.push('/arena/apply')}
        />
      )}
    </Section>
  );
}
