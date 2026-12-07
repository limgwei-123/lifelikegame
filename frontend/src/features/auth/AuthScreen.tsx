import { t, useLocale } from '../../i18n';
import { Link, router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState, type ComponentRef } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Brand, Button, Field, Icon, Message } from '../../components/ui';
import { JourneyArt } from '../../components/JourneyArt';
import { useSession } from '../../session/SessionProvider';
import { useTheme } from '../../theme/ThemeProvider';
import { validUsername } from '../account/model';
import { GoogleButton } from './GoogleButton';
import { requestGoogleToken } from './google';

export function AuthScreen({ register = false }: { register?: boolean }) {
  useLocale();
  const { width, height } = useWindowDimensions();
  const wide = width >= 900;
  const compact = !wide && (height < 800 || register);
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  const { controller, pending, error, notice } = useSession();
  const params = useLocalSearchParams<{ email?: string }>();
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState(params.email ?? '');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [validation, setValidation] = useState<string | null>(null);
  const emailRef = useRef<ComponentRef<typeof TextInput>>(null);
  const passwordRef = useRef<ComponentRef<typeof TextInput>>(null), confirmRef = useRef<ComponentRef<typeof TextInput>>(null);
  const submitting = useRef(false), mounted = useRef(true);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  const submit = async () => {
    if (submitting.current || pending) return;
    setValidation(null);
    if (register && !validUsername(username)) { setValidation(t("用户名需为 3–30 个英文字母、数字或下划线。")); return; }
    if (register && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) { setValidation(t("请输入有效的邮箱地址。")); return; }
    if (!register && !email.trim()) { setValidation(t("请输入用户名或邮箱。")); return; }
    if (!password) { setValidation(t("请输入密码。")); return; }
    if (register && (password.length < 8 || password.length > 128 || !password.trim())) {
      setValidation(t("请使用 8–128 个字符的密码。")); return;
    }
    if (register && password !== confirm) { setValidation(t("两次输入的密码不一致。")); return; }
    submitting.current = true;
    try {
      if (register) {
        if (await controller.signUp(username, email, password) && mounted.current) {
          setPassword(''); setConfirm('');
          router.replace({ pathname: '/login', params: { email: email.trim() } });
        }
      } else await controller.signIn(email, password);
    } finally { submitting.current = false; }
  };
  return <KeyboardAvoidingView style={{ flex: 1, backgroundColor: colors.background }}
    behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
    <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={[auth.scroll,
      { paddingTop: Math.max(compact ? 12 : 32, insets.top + (compact ? 8 : 20)), paddingBottom: Math.max(compact ? 12 : 28, insets.bottom + (compact ? 8 : 20)) }]}>
      <View style={[auth.layout, wide && auth.wide]}>
        {wide && <View style={auth.story}>
          <Brand large />
          <JourneyArt />
          <Text style={[auth.storyTitle, { color: colors.text }]}>{t("把每次行动，")}{ '\n' }{t("变成一点进步。")}</Text>
          <Text style={[auth.storyBody, { color: colors.muted }]}>{t("你的目标，你的冒险。")}</Text>
        </View>}
        <View style={[auth.form, { backgroundColor: colors.surface, borderColor: colors.border }, !wide && auth.phoneForm, compact && { padding: 16, gap: 6 }]}>
          {!wide && <View style={{ marginBottom: compact ? 0 : 16 }}><Brand large={!compact} /></View>}
          {!compact && <View style={[auth.eyebrow, { backgroundColor: colors.accentSoft }]}>
            <Icon name={register ? 'flag' : 'sun'} size={15} color={colors.accent} />
            <Text style={{ color: colors.accent, fontSize: 12, fontWeight: '600' }}>{register ? t("新的开始") : t("继续你的旅程")}</Text>
          </View>}
          <Text accessibilityRole="header" style={[auth.title, compact && { fontSize: 24 }, { color: colors.text }]}>{register ? t("创建你的账号") : t("欢迎回来")}</Text>
          {!compact && <Text style={[auth.subtitle, { color: colors.muted }]}>{register ? t("从今天开始，记录每一点进步。") : t("登录后，继续自己的冒险。")}</Text>}
          <Message text={validation ?? error} />
          {!register && <Message text={notice} success={notice === '注册成功，请登录。'} />}
          <View style={[auth.fields, compact && { gap: 8, marginTop: 0, marginBottom: 0 }]}>
            {register && <Field compact={compact} label={t("用户名")} icon="user" value={username} onChangeText={setUsername}
              placeholder={t("3–30 个英文字母、数字或下划线")} autoCapitalize="none" autoCorrect={false}
              autoComplete="username-new" textContentType="username" maxLength={30} returnKeyType="next"
              onSubmitEditing={() => emailRef.current?.focus()} editable={!pending} />}
            <Field compact={compact} inputRef={emailRef} label={register ? t("邮箱") : t("用户名或邮箱")} icon="mail" value={email} onChangeText={setEmail} placeholder="you@example.com"
              keyboardType={register ? "email-address" : "default"} autoCapitalize="none" autoCorrect={false} autoComplete={register ? "email" : "username"}
              textContentType={register ? "emailAddress" : "username"} returnKeyType="next" onSubmitEditing={() => passwordRef.current?.focus()} editable={!pending} />
            <Field compact={compact} label={t("密码")} icon="lock" secret value={password} onChangeText={setPassword}
              placeholder={register ? t("至少 8 个字符") : t("请输入密码")} inputRef={passwordRef}
              autoCapitalize="none" autoCorrect={false} autoComplete={register ? 'new-password' : 'current-password'}
              textContentType={register ? 'newPassword' : 'password'} returnKeyType={register ? 'next' : 'go'}
              onSubmitEditing={() => { if (register) confirmRef.current?.focus(); else void submit(); }} editable={!pending} />
            {register && <Field compact={compact} label={t("确认密码")} icon="shield" secret value={confirm} onChangeText={setConfirm}
              placeholder={t("再输入一次密码")} inputRef={confirmRef} autoCapitalize="none" autoCorrect={false}
              autoComplete="new-password" textContentType="newPassword" returnKeyType="go"
              onSubmitEditing={() => { void submit(); }} editable={!pending} />}
          </View>
          {!register && <Link href="/forgot-password" asChild>
            <Pressable accessibilityRole="link" disabled={pending} style={StyleSheet.flatten([auth.link, { alignSelf: 'flex-end' }, compact && { paddingVertical: 6 }])}>
              <Text style={{ color: colors.accent, fontSize: 13, fontWeight: '600' }}>{t('忘记密码？')}</Text>
            </Pressable>
          </Link>}
          <Button compact={compact} title={register ? t("创建账号") : t("登录")} icon="arrow-right" busy={pending} onPress={() => { void submit(); }} />
          <View style={auth.switcher}>
            <Text style={{ color: colors.muted, fontSize: 13 }}>{register ? t("已经有账号？") : t("还没有账号？")}</Text>
            <Link href={register ? '/login' : '/register'} replace asChild>
              <Pressable accessibilityRole="link" disabled={pending} style={StyleSheet.flatten([auth.link, compact && { paddingVertical: 8 }])}>
                <Text style={{ color: colors.accent, fontWeight: '700', fontSize: 13 }}>{register ? t("返回登录") : t("创建账号")}</Text>
              </Pressable>
            </Link>
          </View>
          <GoogleButton iconOnly disabled={pending} onPress={() => {
            if (submitting.current || pending) return;
            setValidation(null); setPassword(''); setConfirm('');
            submitting.current = true;
            void controller.signInGoogle(requestGoogleToken).finally(() => { submitting.current = false; });
          }} />
        </View>
      </View>
    </ScrollView>
  </KeyboardAvoidingView>;
}
const auth = StyleSheet.create({
  scroll: { flexGrow: 1, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 20 },
  layout: { width: '100%', maxWidth: 470 },
  wide: { maxWidth: 1020, flexDirection: 'row', alignItems: 'center', gap: 90, paddingHorizontal: 25 },
  story: { flex: 1, alignItems: 'flex-start', gap: 15, paddingBottom: 30 },
  storyTitle: { fontSize: 35, fontWeight: '800', lineHeight: 51, letterSpacing: -1 },
  storyBody: { fontSize: 15, lineHeight: 25 },
  form: { flex: 1, padding: 36, borderRadius: 28, borderWidth: 1, gap: 16, maxWidth: 450 },
  phoneForm: { padding: 25 },
  eyebrow: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', gap: 7, paddingHorizontal: 10, paddingVertical: 7, borderRadius: 20 },
  title: { fontSize: 28, fontWeight: '800', letterSpacing: -0.7, marginTop: 4 },
  subtitle: { fontSize: 13, lineHeight: 21, marginTop: -8 },
  fields: { gap: 19, marginTop: 15, marginBottom: 5 },
  switcher: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 3 },
  link: { paddingHorizontal: 7, paddingVertical: 13 },
});
