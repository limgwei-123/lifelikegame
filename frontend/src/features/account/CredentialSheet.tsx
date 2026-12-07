import { useEffect, useRef, useState, type ComponentRef } from 'react';
import { Text, TextInput, View } from 'react-native';
import { ApiError } from '../../api/client';
import { Sheet } from '../../components/Sheet';
import { Button, Field, Message } from '../../components/ui';
import { t, useLocale } from '../../i18n';
import { useSession } from '../../session/SessionProvider';
import { useTheme } from '../../theme/ThemeProvider';
import { credentialErrors } from './model';

export function CredentialSheet({ onClose }: { onClose: () => void }) {
  useLocale();
  const { controller, user } = useSession(), { colors } = useTheme();
  const [username, setUsername] = useState(user?.username ?? ''), [next, setNext] = useState(''), [confirm, setConfirm] = useState('');
  const [fields, setFields] = useState<ReturnType<typeof credentialErrors>>({});
  const [busy, setBusy] = useState(false), [error, setError] = useState<string | null>(null);
  const lock = useRef(false), mounted = useRef(true), request = useRef<AbortController | null>(null);
  const nextRef = useRef<ComponentRef<typeof TextInput>>(null), confirmRef = useRef<ComponentRef<typeof TextInput>>(null);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; request.current?.abort(); }; }, []);
  const submit = async () => {
    if (lock.current) return;
    const errors = credentialErrors(username, next, confirm); setFields(errors); setError(null);
    if (Object.keys(errors).length) return;
    const context = controller.captureAuth();
    if (!context) return;
    lock.current = true; setBusy(true); request.current = new AbortController();
    try { await controller.setInitialPassword(username, next, request.current.signal); }
    catch (cause) {
      if (mounted.current && controller.isCurrent(context)) setError(cause instanceof ApiError ? cause.message : '请求未能完成，请稍后再试。');
    } finally { lock.current = false; if (mounted.current) setBusy(false); }
  };
  return <Sheet center title="创建登录账号" busy={busy} onClose={onClose}>
    <Text style={{ color: colors.muted, lineHeight: 22 }}>{t('为当前账号创建用户名和密码。你的资料、进度和 Google 绑定会保留，成功后请重新登录。')}</Text>
    <View style={{ gap: 10 }}>
      <Field compact label={t('用户名')} icon="user" value={username} onChangeText={setUsername} editable={!busy && !user?.username}
        autoCapitalize="none" autoCorrect={false} autoComplete="username-new" textContentType="username" maxLength={30}
        placeholder={t('3–30 个英文字母、数字或下划线')} returnKeyType="next" onSubmitEditing={() => nextRef.current?.focus()} aria-invalid={!!fields.username} />
      <Message text={fields.username || null} />
      <Field compact label={t('新密码')} icon="key" secret value={next} onChangeText={setNext} editable={!busy} inputRef={nextRef}
        autoCapitalize="none" autoCorrect={false} autoComplete="new-password" textContentType="newPassword" maxLength={256}
        returnKeyType="next" onSubmitEditing={() => confirmRef.current?.focus()} aria-invalid={!!fields.next} />
      <Message text={fields.next || null} />
      <Field compact label={t('确认新密码')} icon="shield" secret value={confirm} onChangeText={setConfirm} editable={!busy} inputRef={confirmRef}
        autoCapitalize="none" autoCorrect={false} autoComplete="new-password" textContentType="newPassword" maxLength={256}
        returnKeyType="go" onSubmitEditing={() => { void submit(); }} aria-invalid={!!fields.confirm} />
      <Message text={fields.confirm || null} />
    </View>
    <Message text={error} />
    <Button compact title={t('创建登录账号')} busy={busy} onPress={() => { void submit(); }} />
  </Sheet>;
}
