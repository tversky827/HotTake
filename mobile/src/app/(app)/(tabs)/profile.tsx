import { LoadingView, Screen } from '@/components/ui';
import { useMe } from '@/features/auth/useMe';
import { ProfileView } from '@/features/profile/ProfileView';

export default function MyProfile() {
  const me = useMe();
  return <Screen padded={false}>{me.data?.username ? <ProfileView username={me.data.username} /> : <LoadingView />}</Screen>;
}
