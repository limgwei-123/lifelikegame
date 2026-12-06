import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Keyboard, Pressable, Text, View } from 'react-native';
import { ApiError } from '../../api/client';
import { unlinkGoogle } from '../../api/auth';
import { Sheet } from '../../components/Sheet';
import { Button, Icon, Message } from '../../components/ui';
import { t, useLocale } from '../../i18n';
import { useSession } from '../../session/SessionProvider';
import { useTheme } from '../../theme/ThemeProvider';
import { useAuthMethods } from './useAuthMethods';

export function GoogleAccountSheet({ onClose }: { onClose: () => void }) {
  useLocale();
  const { user, api, controller } = useSession(), { colors } = useTheme();
  const { methods, error: loadError, reload } = useAuthMethods();
  const [busy, setBusy] = useState(false), [error, setError] = useState<string | null>(null);
  const submitting = useRef(false), request = useRef<AbortController | null>(null), mounted = useRef(true);
  useEffect(() => { Keyboard.dismiss(); mounted.current = true; return () => { mounted.current = false; request.current?.abort(); }; }, []);
  const unlink = async () => {
    if (submitting.current || !methods?.google_linked || !methods.password_enabled) return;
    setError(null);
    const context = controller.captureAuth();
    if (!context) return;
    submitting.current = true; setBusy(true); request.current = new AbortController();
    try {
      await unlinkGoogle(api, context, request.current.signal);
      if (mounted.current && controller.isCurrent(context)) onClose();
    } catch (cause) {
      if (mounted.current && controller.isCurrent(context)) setError(cause instanceof ApiError ? cause.message : '请求未能完成，请稍后再试。');
    } finally {
      submitting.current = false;
      if (mounted.current) setBusy(false);
    }
  };
  const setPassword = () => { onClose(); router.push({ pathname: '/forgot-password', params: { email: user?.email } }); };
  const destructive = (label: string, action: () => void) => <Pressable accessibilityRole="button" accessibilityLabel={t(label)}
    accessibilityState={{ disabled: busy, busy }} disabled={busy} onPress={action}
    style={{ minHeight: 50, paddingHorizontal: 16, borderRadius: 14, backgroundColor: colors.dangerSoft, alignItems: 'center', justifyContent: 'center' }}>
    {busy ? <ActivityIndicator color={colors.danger} /> : <Text style={{ color: colors.danger, fontWeight: '700', fontSize: 15 }}>{t(label)}</Text>}
  </Pressable>;
  return <Sheet center title={methods?.google_linked && methods.password_enabled ? '解除 Google 绑定？' : 'Google 账号'} busy={busy} onClose={onClose}>
    <Text selectable style={{ color: colors.muted, lineHeight: 22 }}>{user?.email}</Text>
    <Message text={error} />
    {loadError ? <><Message text={loadError} /><Button secondary title={t('重试')} onPress={reload} /></>
      : !methods ? <ActivityIndicator color={colors.accent} />
      : methods.google_linked && methods.password_enabled ? <>
        <Text style={{ color: colors.text, lineHeight: 23 }}>{t('解除后，请使用邮箱和密码登录。你的资料和进度会保留。')}</Text>
        <Button secondary title={t('取消')} disabled={busy} onPress={onClose} />
        {destructive('确认解除绑定', () => { void unlink(); })}
      </> : methods.google_linked ? <View style={{ gap: 16 }}>
        <Icon name="check-circle" size={32} color={colors.accent} />
        <Text style={{ color: colors.text, fontSize: 18, fontWeight: '700' }}>{t('Google 账号已绑定')}</Text>
        <Text style={{ color: colors.muted, lineHeight: 23 }}>{t('下次可以使用 Google 登录，原有资料和进度会保留。')}</Text>
        <Text style={{ color: colors.muted, lineHeight: 23 }}>{t('解除绑定前，请先设置密码，避免无法登录。')}</Text>
        <Button title={t('设置密码')} onPress={setPassword} />
      </View> : <>
        <Button secondary title={t('关闭')} onPress={onClose} />
      </>}
  </Sheet>;
}
