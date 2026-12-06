import { t, useLocale } from '../i18n';
import Feather from '@expo/vector-icons/Feather';
import { useState, type ComponentProps, type ComponentRef, type PropsWithChildren, type Ref } from 'react';
import { ActivityIndicator, Image, Pressable, StyleSheet, Text, TextInput, View, type TextInputProps, type ViewStyle } from 'react-native';
import { useTheme } from '../theme/ThemeProvider';

export type IconName = ComponentProps<typeof Feather>['name'];
export function Icon({ name, size = 20, color }: { name: IconName; size?: number; color?: string }) {
  const { colors } = useTheme();
  return <Feather name={name} size={size} color={color ?? colors.text} accessible={false} />;
}

export function AdventurerAvatar({ size = 60 }: { size?: number }) {
  const { colors } = useTheme();
  return <View style={{ width: size, height: size, borderRadius: size * 0.3, backgroundColor: colors.accentSoft,
    alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }}>
    <Image source={require('../../assets/brand/adventurer.png')} accessible={false} resizeMode="contain"
      style={{ width: size * 0.9, height: size * 0.9 }} />
  </View>;
}

export function Brand({ large = false }: { large?: boolean }) {
  const { colors, isDark } = useTheme();
  const size = large ? 43 : 32;
  const imageSize = isDark ? size * 1.45 : size;
  return <View style={styles.brand}>
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center',
      borderRadius: isDark ? size * 0.25 : 0, overflow: 'hidden' }}>
      <Image source={isDark ? require('../../assets/brand/logo.jpg') : require('../../assets/brand/logo-light.png')}
        accessible={false} resizeMode="contain" style={{ width: imageSize, height: imageSize }} />
    </View>
    <Text style={{ color: colors.text, fontWeight: '800', fontSize: large ? 22 : 16, letterSpacing: -0.5 }}>Lifelikegame</Text>
  </View>;
}

export function Button({ title, onPress, busy = false, secondary = false, icon, disabled = false, testID, compact = false, accessibilityLabel }:
  { title: string; onPress: () => void; busy?: boolean; secondary?: boolean; icon?: IconName; disabled?: boolean; testID?: string; compact?: boolean; accessibilityLabel?: string }) {
  useLocale();
  const { colors } = useTheme();
  const unavailable = disabled || busy;
  return <Pressable accessibilityRole="button" accessibilityLabel={accessibilityLabel || title}
    accessibilityState={{ disabled: unavailable, busy }} disabled={unavailable} onPress={onPress} testID={testID}
    style={({ pressed }) => [styles.button, compact && { minHeight: 44, paddingHorizontal: 13, borderRadius: 12, gap: 5 }, { backgroundColor: secondary ? colors.mutedSurface : colors.accent,
      opacity: unavailable ? 0.65 : pressed ? 0.8 : 1 }]}>
    {busy ? <ActivityIndicator color={secondary ? colors.text : colors.accentText} />
      : icon ? <Icon name={icon} color={secondary ? colors.text : colors.accentText} size={compact ? 16 : 18} /> : null}
    <Text style={[styles.buttonText, compact && { fontSize: 13 }, { color: secondary ? colors.text : colors.accentText }]}>{title}</Text>
  </Pressable>;
}

export function Field({ label, icon, secret = false, inputRef, compact = false, ...props }:
  TextInputProps & { label: string; icon: IconName; secret?: boolean; compact?: boolean; inputRef?: Ref<ComponentRef<typeof TextInput>> }) {
  useLocale();
  const { colors } = useTheme();
  const [focused, setFocused] = useState(false);
  const [visible, setVisible] = useState(false);
  return <View style={{ gap: compact ? 6 : 9 }}>
    <Text style={{ color: colors.text, fontSize: 13, fontWeight: '600' }}>{label}</Text>
    <View style={[styles.field, compact && { minHeight: 48 }, { backgroundColor: colors.surface, borderColor: focused ? colors.accent : colors.border }]}>
      <Icon name={icon} size={18} color={colors.muted} />
      <TextInput {...props} ref={inputRef} accessibilityLabel={label} placeholderTextColor={colors.muted}
        secureTextEntry={secret && !visible} onFocus={() => setFocused(true)} onBlur={() => setFocused(false)}
        style={[styles.input, compact && { minHeight: 46, paddingVertical: 10 }, { color: colors.text, textAlignVertical: props.multiline ? 'top' : 'center' }]} />
      {secret && <Pressable accessibilityRole="button" accessibilityLabel={visible ? t("隐藏密码") : t("显示密码")}
        onPress={() => setVisible(value => !value)} hitSlop={10} style={styles.eye}>
        <Icon name={visible ? 'eye-off' : 'eye'} color={colors.muted} size={18} />
      </Pressable>}
    </View>
  </View>;
}

export function Card({ children, style }: PropsWithChildren<{ style?: ViewStyle }>) {
  const { colors } = useTheme();
  return <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }, style]}>{children}</View>;
}

export function Message({ text, success = false }: { text: string | null; success?: boolean }) {
  useLocale();
  const { colors } = useTheme();
  if (!text) return null;
  return <View style={[styles.message, { backgroundColor: success ? colors.successSoft : colors.dangerSoft }]}>
    <Text accessibilityRole="alert" accessibilityLiveRegion="polite"
      style={{ color: success ? colors.success : colors.danger, fontSize: 13, lineHeight: 21 }}>{t(text)}</Text>
  </View>;
}

export const styles = StyleSheet.create({
  brand: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  button: { minHeight: 50, paddingHorizontal: 20, borderRadius: 14, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 9 },
  buttonText: { fontSize: 15, fontWeight: '700' },
  field: { borderWidth: 1, borderRadius: 13, paddingLeft: 16, flexDirection: 'row', alignItems: 'center', minHeight: 56, gap: 12 },
  input: { flex: 1, minWidth: 0, fontSize: 15, minHeight: 54, paddingVertical: 14, paddingLeft: 4, paddingRight: 16, outlineStyle: 'solid', outlineWidth: 0 },
  eye: { minWidth: 44, minHeight: 48, alignItems: 'center', justifyContent: 'center' },
  card: { borderRadius: 24, borderWidth: 1, padding: 24 },
  message: { padding: 12, borderRadius: 12 },
});
