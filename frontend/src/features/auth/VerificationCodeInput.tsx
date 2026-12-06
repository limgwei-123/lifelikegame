import { useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';
import { t, useLocale } from '../../i18n';
import { useTheme } from '../../theme/ThemeProvider';

/** One real input keeps OTP autofill, paste and backspace consistent on native/web. */
export function VerificationCodeInput({ value, onChange, disabled, onSubmit }:
  { value: string; onChange: (value: string) => void; disabled: boolean; onSubmit: () => void }) {
  useLocale();
  const { colors } = useTheme();
  const [focused, setFocused] = useState(false);
  return <View style={styles.wrapper}>
    <View style={styles.cells} pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" aria-hidden>
      {Array.from({ length: 6 }, (_, i) => <View key={i} testID={`code-digit-${i}`} style={[styles.cell,
        { backgroundColor: colors.surface, borderColor: focused && i === Math.min(value.length, 5) ? colors.accent : colors.border }]}>
        <Text style={[styles.digit, { color: colors.text }]}>{value[i] || ''}</Text>
      </View>)}
    </View>
    <TextInput accessibilityLabel={t('验证码')} value={value} onChangeText={text => onChange(text.replace(/[^0-9]/g, '').slice(0, 6))}
      keyboardType="number-pad" inputMode="numeric" autoComplete="one-time-code" textContentType="oneTimeCode"
      autoCapitalize="none" autoCorrect={false} editable={!disabled} autoFocus caretHidden
      selection={{ start: value.length, end: value.length }} onFocus={() => setFocused(true)} onBlur={() => setFocused(false)}
      onSubmitEditing={onSubmit} returnKeyType="go" style={styles.input} />
  </View>;
}

const styles = StyleSheet.create({
  wrapper: { width: '100%', marginVertical: 8 },
  cells: { flexDirection: 'row', gap: 8 },
  cell: { flex: 1, minWidth: 0, height: 56, borderRadius: 11, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  digit: { fontSize: 28, fontWeight: '700', lineHeight: 36 },
  input: { position: 'absolute', top: 0, bottom: 0, left: 0, right: 0,
    opacity: 0.02, color: 'transparent', backgroundColor: 'transparent', fontSize: 28 },
});
