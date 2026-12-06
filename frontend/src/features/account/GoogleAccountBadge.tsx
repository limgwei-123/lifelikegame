import { useState } from 'react';
import { ActivityIndicator, Image, Pressable, View } from 'react-native';
import { t, useLocale } from '../../i18n';
import { useTheme } from '../../theme/ThemeProvider';

export function GoogleAccountBadge({ linked, photo, loading, disabled, onPress }:
  { linked: boolean; photo?: string | null; loading: boolean; disabled: boolean; onPress: () => void }) {
  useLocale();
  const { colors } = useTheme();
  const [failed, setFailed] = useState<string | null>(null);
  const showPhoto = linked && !!photo && photo !== failed;
  return <Pressable testID="profile-google-account" accessibilityRole="button" accessibilityLabel={t('Google 账号')}
    accessibilityHint={t(linked ? '解除 Google 绑定？' : '绑定 Google 账号')}
    accessibilityState={{ disabled: disabled || loading, busy: loading, selected: linked }} disabled={disabled || loading} onPress={onPress}
    style={({ pressed }) => ({ width: 48, height: 48, flexShrink: 0, borderRadius: 24, borderWidth: 1,
      borderColor: colors.border, backgroundColor: '#ffffff', alignItems: 'center', justifyContent: 'center', opacity: pressed || disabled ? 0.6 : 1 })}>
    {loading ? <ActivityIndicator color={colors.accent} /> : showPhoto ? <>
      <Image testID="google-profile-avatar" source={{ uri: photo }} accessibilityLabel={t('Google 头像')}
        onError={() => setFailed(photo)} style={{ width: 46, height: 46, borderRadius: 23 }} />
      <View style={{ position: 'absolute', right: -1, bottom: -1, padding: 2, borderRadius: 9, backgroundColor: '#ffffff' }}>
        <Image source={require('../../../assets/brand/google-g.png')} accessible={false} style={{ width: 12, height: 12 }} />
      </View>
    </> : <Image testID="google-profile-icon" source={require('../../../assets/brand/google-g.png')} accessible={false} style={{ width: 22, height: 22 }} />}
  </Pressable>;
}
