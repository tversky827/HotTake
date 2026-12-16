import { StyleSheet, View } from 'react-native';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import { colors } from '@/theme/tokens';
import { storageUrl } from '@/lib/supabase';
import { Text } from './Text';

type Props = {
  path?: string | null;
  /** Local URI preview (e.g. freshly picked image) */
  uri?: string | null;
  name?: string | null;
  size?: number;
  anonymous?: boolean;
};

/** Profile picture with initials fallback and a distinct anonymous mask. */
export function Avatar({ path, uri, name, size = 40, anonymous }: Props) {
  const dim = { width: size, height: size, borderRadius: size / 2 };
  if (anonymous) {
    return (
      <View style={[styles.base, dim, styles.anon]} accessibilityLabel="Anonymous">
        <Ionicons name="eye-off" size={size * 0.45} color={colors.textSecondary} />
      </View>
    );
  }
  const src = uri ?? storageUrl('avatars', path);
  if (src) {
    return (
      <Image
        source={{ uri: src }}
        style={[styles.base, dim]}
        contentFit="cover"
        transition={150}
        cachePolicy="memory-disk"
        recyclingKey={src}
        accessibilityIgnoresInvertColors
      />
    );
  }
  const initials = (name ?? '?').trim().split(/\s+/).map((p) => p[0]).slice(0, 2).join('').toUpperCase();
  return (
    <View style={[styles.base, dim]}>
      <Text style={{ fontSize: size * 0.38, fontWeight: '800', color: colors.textSecondary }}>{initials || '?'}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  base: { backgroundColor: colors.surfaceAlt, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  anon: { borderWidth: 1, borderColor: colors.border, borderStyle: 'dashed' },
});
