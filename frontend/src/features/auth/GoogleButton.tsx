import { ActivityIndicator, Image, Pressable, Text } from 'react-native';
import { t, useLocale } from '../../i18n';
import { useTheme } from '../../theme/ThemeProvider';
import { googleAvailability } from './google';

export function GoogleButton({ onPress, busy = false, disabled = false, binding = false, iconOnly = false }:
  { onPress: () => void; busy?: boolean; disabled?: boolean; binding?: boolean; iconOnly?: boolean }) {
  useLocale();
  const { colors } = useTheme();
  const locked = disabled || busy || !!googleAvailability();
  return <Pressable accessibilityRole="button" accessibilityLabel={t(binding ? '绑定 Google 账号' : '使用 Google 继续')}
    accessibilityState={{ disabled: locked, busy }} disabled={locked} onPress={onPress}
    style={({ pressed }) => ({ alignSelf: iconOnly ? 'center' : 'stretch', width: iconOnly ? 48 : undefined,
      minHeight: 48, paddingHorizontal: iconOnly ? 0 : 16, borderRadius: iconOnly ? 24 : 14,
      borderWidth: 1, borderColor: colors.border, backgroundColor: '#ffffff', flexDirection: 'row', gap: 10,
      alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.7 : 1 })}>
    {busy ? <ActivityIndicator color="#1f1f1f" /> : <Image source={require('../../../assets/brand/google-g.png')} accessible={false} style={{ width: 20, height: 20 }} />}
    {!iconOnly && <Text style={{ color: '#1f1f1f', fontSize: 14, fontWeight: '600' }}>{t('绑定 Google 账号')}</Text>}
  </Pressable>;
}
