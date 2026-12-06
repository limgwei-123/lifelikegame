import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ApiError } from '../../api/client';
import { Brand, Button, Field, Message } from '../../components/ui';
import { t, useLocale } from '../../i18n';
import { useSession } from '../../session/SessionProvider';
import { useTheme } from '../../theme/ThemeProvider';
import { requestRecovery, verifyRecoveryCode, resetPasswordAndClearSession } from './recovery';
import { VerificationCodeInput } from './VerificationCodeInput';

export function PasswordRecoveryScreen() {
  const { locale } = useLocale();
  const { api, controller } = useSession();
  const { colors } = useTheme(), insets = useSafeAreaInsets();
  const compact = useWindowDimensions().height < 760;
  const params = useLocalSearchParams<{ email?: string }>();
  const [phase, setPhase] = useState<'email' | 'verify' | 'password' | 'done'>('email');
  const [email, setEmail] = useState(typeof params.email === 'string' ? params.email : ''), [code, setCode] = useState('');
  const [password, setPassword] = useState(''), [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false), [error, setError] = useState<string | null>(null);
  const [retryAt, setRetryAt] = useState(0), [now, setNow] = useState(Date.now());
  const resetToken = useRef<string | null>(null);
  const submitting = useRef(false), mounted = useRef(true);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; resetToken.current = null; }; }, []);
  useEffect(() => {
    if (phase !== 'verify') return;
    const interval = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(interval);
  }, [phase]);
  const remaining = Math.max(0, Math.ceil((retryAt - now) / 1000));
  const clearPrivate = () => { resetToken.current = null; setCode(''); setPassword(''); setConfirm(''); };
  const handleError = (cause: unknown) => {
    if (mounted.current) setError(cause instanceof ApiError ? cause.message : '请求未能完成，请稍后再试。');
  };
  const sendCode = async () => {
    if (submitting.current || (phase === 'verify' && Date.now() < retryAt)) return;
    setError(null);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) { setError('请输入有效的邮箱地址。'); return; }
    submitting.current = true; setBusy(true);
    try {
      await requestRecovery(api, email, locale);
      if (mounted.current) {
        const sentAt = Date.now();
        setEmail(email.trim()); clearPrivate(); setNow(sentAt); setRetryAt(sentAt + 60_000); setPhase('verify');
      }
    } catch (cause) { handleError(cause); }
    finally { submitting.current = false; if (mounted.current) setBusy(false); }
  };
  const verifyCode = async () => {
    if (submitting.current) return;
    setError(null);
    if (!/^[0-9]{6}$/.test(code)) { setError('请输入 6 位数字验证码。'); return; }
    submitting.current = true; setBusy(true);
    try {
      const token = await verifyRecoveryCode(api, email, code);
      if (mounted.current) { resetToken.current = token; setCode(''); setPhase('password'); }
    } catch (cause) { handleError(cause); }
    finally { submitting.current = false; if (mounted.current) setBusy(false); }
  };
  const reset = async () => {
    if (submitting.current) return;
    setError(null);
    if (!resetToken.current) { setPhase('verify'); setError('验证已过期，请重新获取验证码。'); return; }
    if (password.length < 8 || password.length > 128 || !password.trim()) { setError('请使用 8–128 个字符的密码。'); return; }
    if (password !== confirm) { setError('两次输入的密码不一致。'); return; }
    submitting.current = true; setBusy(true);
    try {
      await resetPasswordAndClearSession(controller, email, resetToken.current, password);
      if (mounted.current) { clearPrivate(); setPhase('done'); }
    } catch (cause) {
      if (mounted.current && cause instanceof ApiError && cause.code === 'PASSWORD_RESET_EXPIRED') {
        clearPrivate(); setNow(Date.now()); setPhase('verify');
      }
      handleError(cause);
    } finally { submitting.current = false; if (mounted.current) setBusy(false); }
  };
  const returnToLogin = async () => {
    clearPrivate();
    router.replace(controller.getSnapshot().status === 'signedIn' ? '/' : '/login');
  };
  const submit = phase === 'email' ? sendCode : phase === 'verify' ? verifyCode : reset;
  return <KeyboardAvoidingView style={{ flex: 1, backgroundColor: colors.background }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
    <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={[styles.scroll,
      { paddingTop: Math.max(compact ? 12 : 32, insets.top + (compact ? 8 : 20)), paddingBottom: Math.max(compact ? 12 : 28, insets.bottom + (compact ? 8 : 20)) }]}>
      <View style={[styles.card, compact && { padding: 20, gap: 12 }, { backgroundColor: colors.surface, borderColor: colors.border }]}>
        <Brand large={!compact} />
        <Text accessibilityRole="header" style={[styles.title, compact && { fontSize: 24 }, { color: colors.text }]}>{t(phase === 'verify' ? '输入验证码' : phase === 'password' ? '设置新密码' : '找回密码')}</Text>
        {phase === 'done' ? <>
          <Message success text={t('密码已重置，请使用新密码重新登录。')} />
          <Button title={t('返回登录')} onPress={() => { void returnToLogin(); }} />
        </> : <>
          {phase === 'email' ? <>
            <Text style={{ color: colors.muted, lineHeight: 23 }}>{t('输入注册邮箱，我们会向你发送验证码。')}</Text>
            <Field compact={compact} label={t('邮箱')} icon="mail" value={email} onChangeText={setEmail} placeholder="you@example.com"
              keyboardType="email-address" autoCapitalize="none" autoCorrect={false} autoComplete="email" editable={!busy}
              returnKeyType="go" onSubmitEditing={() => { void sendCode(); }} />
          </> : phase === 'verify' ? <>
            <View style={{ gap: 8 }}>
              <Text style={{ color: colors.muted, lineHeight: 23 }}>{t('请输入邮箱收到的 6 位验证码。')}</Text>
              <Text style={{ color: colors.text, fontSize: 15, fontWeight: '600' }}>{email}</Text>
            </View>
            <VerificationCodeInput value={code} onChange={setCode} disabled={busy} onSubmit={() => { void verifyCode(); }} />
            <Text style={{ color: colors.muted, fontSize: 12, lineHeight: 20 }}>{t('验证码 10 分钟内有效。')}</Text>
          </> : <>
            <Text style={{ color: colors.muted, lineHeight: 23 }}>{t('邮箱验证成功，请设置新密码。')}</Text>
            <Field compact={compact} label={t('新密码')} icon="lock" secret value={password} onChangeText={setPassword} placeholder={t('至少 8 个字符')}
              autoCapitalize="none" autoCorrect={false} autoComplete="new-password" editable={!busy} autoFocus />
            <Field compact={compact} label={t('确认密码')} icon="shield" secret value={confirm} onChangeText={setConfirm} placeholder={t('再输入一次密码')}
              autoCapitalize="none" autoCorrect={false} autoComplete="new-password" editable={!busy}
              returnKeyType="go" onSubmitEditing={() => { void reset(); }} />
          </>}
          <Message text={error ? t(error) : null} />
          <Button compact={compact} title={t(phase === 'email' ? '发送验证码' : phase === 'verify' ? '验证并继续' : '设置新密码')} busy={busy}
            onPress={() => { void submit(); }} />
          {phase === 'verify' && <>
            <View style={styles.actions}>
              <View style={{ flex: 1 }}><Button compact secondary title={remaining > 0 ? t('重新发送（{0}秒）', [remaining]) : t('重新发送')}
                disabled={busy || remaining > 0} onPress={() => { void sendCode(); }} /></View>
              <Button compact secondary title={t('更换邮箱')} disabled={busy} onPress={() => { clearPrivate(); setError(null); setPhase('email'); }} />
            </View>
            <Text style={{ color: colors.muted, fontSize: 12, lineHeight: 20 }}>{t('未收到邮件？请检查垃圾邮件（Spam）。')}</Text>
          </>}
          <Button compact={compact} secondary title={t('返回登录')} disabled={busy} onPress={() => { void returnToLogin(); }} />
        </>}
      </View>
    </ScrollView>
  </KeyboardAvoidingView>;
}

const styles = StyleSheet.create({
  scroll: { flexGrow: 1, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 20 },
  card: { width: '100%', maxWidth: 450, padding: 25, borderRadius: 28, borderWidth: 1, gap: 20 },
  title: { fontSize: 28, fontWeight: '800' },
  actions: { flexDirection: 'row', gap: 10, alignItems: 'center' },
});
