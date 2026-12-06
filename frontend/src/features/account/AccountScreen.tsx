import { t, useLocale } from '../../i18n';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ApiError } from '../../api/client';
import { linkGoogleFromChooser } from '../../api/auth';
import { requestGoogleToken } from '../auth/google';
import { ActivityIndicator, Keyboard, Pressable, Text, View } from 'react-native';
import { Sheet } from '../../components/Sheet';
import { Page } from '../../components/Page';
import { Button, Card, Icon, Message, type IconName } from '../../components/ui';
import { useSession } from '../../session/SessionProvider';
import { useTheme } from '../../theme/ThemeProvider';
import { useHome } from '../home/HomeProvider';
import { AppearanceSheet } from './AppearanceSheet';
import { LanguageSheet } from './LanguageSheet';
import { PasswordSheet } from './PasswordSheet';
import { ProfileSheet } from './ProfileSheet';
import { UserAvatar } from './UserAvatar';
import { GoogleAccountSheet } from './GoogleAccountSheet';
import { GoogleAccountBadge } from './GoogleAccountBadge';
import { useAuthMethods } from './useAuthMethods';

export function AccountScreen() {
  const { preference } = useLocale();
  const { user, controller: session, pending } = useSession();
  const { colors, preferences } = useTheme();
  const { busy, error, notice, controller } = useHome();
  const google = useAuthMethods();
  const [binding, setBinding] = useState(false), [bindingError, setBindingError] = useState<string | null>(null);
  const bindingRequest = useRef<AbortController | null>(null), bindingLock = useRef(false), mounted = useRef(true);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; bindingRequest.current?.abort(); }; }, []);
  const [panel, setPanel] = useState<'profile' | 'password' | 'google' | 'appearance' | 'language' | 'logout' | null>(null);
  useFocusEffect(useCallback(() => { void controller.refresh(); google.reload(); }, [controller, google.reload]));
  const open = (value: typeof panel) => { Keyboard.dismiss(); controller.clearMessages(); setPanel(value); };
  const pressGoogle = async () => {
    if (bindingLock.current || busy || pending) return;
    setBindingError(null); Keyboard.dismiss();
    if (!google.methods) { google.reload(); return; }
    if (google.methods.google_linked) { open('google'); return; }
    const context = session.captureAuth();
    if (!context) return;
    bindingLock.current = true; setBinding(true);
    const request = new AbortController(); bindingRequest.current = request;
    try {
      const linked = await linkGoogleFromChooser(session.api, context, () => session.isCurrent(context), requestGoogleToken, request.signal);
      if (linked && mounted.current) google.reload();
    } catch (cause) {
      if (mounted.current && session.isCurrent(context)) setBindingError(cause instanceof ApiError ? cause.message : 'Google 登录未能完成，请重试。');
    } finally {
      bindingLock.current = false;
      if (mounted.current) setBinding(false);
    }
  };
  const row = (title: string, subtitle: string, icon: IconName, value: Exclude<typeof panel, null>, last = false) =>
    <Pressable accessibilityRole="button" accessibilityLabel={title} onPress={() => open(value)} disabled={busy}
      style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 13, padding: 20,
        borderBottomWidth: last ? 0 : 1, borderColor: colors.border, opacity: pressed || busy ? 0.6 : 1 })}>
      <View style={{ padding: 11, borderRadius: 13, backgroundColor: colors.accentSoft }}><Icon name={icon} color={colors.accent} size={20} /></View>
      <View style={{ flex: 1, gap: 6 }}><Text style={{ color: colors.text, fontSize: 15, fontWeight: '700' }}>{title}</Text>
        <Text style={{ color: colors.muted, fontSize: 12 }}>{subtitle}</Text></View>
      <Icon name="chevron-right" color={colors.muted} size={18} />
    </Pressable>;
  const modeName = { light: t("浅色"), dark: t("深色"), system: t("跟随系统") }[preferences.mode];
  return <Page title="我的">
    <Text accessibilityRole="header" style={{ color: colors.text, fontSize: 28, fontWeight: '800' }}>{t("我的")}</Text>
    <Card style={{ gap: 20 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
      <Pressable testID="profile-card" accessibilityRole="button" accessibilityLabel={t('个人资料')} accessibilityHint={t('编辑昵称、头像与时区')}
        disabled={busy || pending} onPress={() => open('profile')} style={({ pressed }) => ({ flex: 1, minWidth: 0,
          flexDirection: 'row', alignItems: 'center', gap: 14, opacity: pressed || busy || pending ? 0.65 : 1 })}>
        <UserAvatar avatarKey={user?.avatar_key} size={72} />
        <View style={{ flex: 1, minWidth: 0, gap: 8 }}>
          <Text testID="profile-name" numberOfLines={1} style={{ color: colors.text, fontSize: 22, fontWeight: '800' }}>{user?.display_name || t("冒险者")}</Text>
          <Text selectable numberOfLines={1} style={{ color: colors.muted, fontSize: 13 }}>{user?.email}</Text>
        </View>
      </Pressable>
      <GoogleAccountBadge linked={google.methods?.google_linked ?? false} photo={google.methods?.google_avatar_url}
        loading={binding || (!google.methods && !google.error)} disabled={busy || pending} onPress={() => { void pressGoogle(); }} />
      </View>
      <View style={{ height: 1, backgroundColor: colors.border }} />
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 7 }}><Icon name="globe" size={14} color={colors.muted} />
        <Text testID="profile-timezone" numberOfLines={1} style={{ flex: 1, color: colors.muted, fontSize: 12 }}>{user?.timezone}</Text>
        <Pressable accessibilityRole="button" accessibilityLabel={t('编辑资料')} disabled={busy || pending} onPress={() => open('profile')}
          style={{ flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 44 }}>
          <Icon name="edit-3" size={14} color={colors.accent} /><Text style={{ color: colors.accent, fontSize: 12, fontWeight: '600' }}>{t("编辑资料")}</Text>
        </Pressable>
      </View>
    </Card>
    <Message text={bindingError ?? google.error} />
    <Message text={error} /><Message text={notice} success />
    <Card style={{ padding: 0, overflow: 'hidden' }}>
      {([
        [t("目标"), 'flag', '/me/goals'],
        [t("评分方案"), 'layers', '/me/scoring'],
        [t("奖励"), 'gift', '/me/rewards'],
        [t("积分记录"), 'list', '/me/points'],
        // ['AI 规划', 'compass', '/me/ai'], // Temporarily hidden; keep the planner for later.
      ] as const).map(([title, icon, path], index, items) => <Pressable key={path} accessibilityRole="button" accessibilityLabel={title}
        disabled={busy} onPress={() => router.push(path)} style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 13,
          padding: 20, borderBottomWidth: index === items.length - 1 ? 0 : 1, borderColor: colors.border, opacity: pressed || busy ? 0.6 : 1 })}>
        <View style={{ padding: 11, borderRadius: 13, backgroundColor: colors.accentSoft }}><Icon name={icon} color={colors.accent} size={20} /></View>
        <Text style={{ flex: 1, color: colors.text, fontSize: 15, fontWeight: '700' }}>{title}</Text>
        <Icon name="chevron-right" color={colors.muted} size={18} />
      </Pressable>)}
    </Card>
    <Card style={{ padding: 0, overflow: 'hidden' }}>
      {row(t("修改密码"), t("账户安全"), 'shield', 'password')}
      {row(t("外观设置"), modeName, 'sliders', 'appearance')}
      {row(t('语言'), preference === 'system' ? t('跟随系统') : preference === 'en' ? 'English' : '简体中文', 'globe', 'language', true)}
    </Card>
    <Pressable accessibilityRole="button" accessibilityLabel={t("退出登录")} accessibilityState={{ disabled: busy || pending, busy: pending }} disabled={busy || pending}
      onPress={() => open('logout')} style={({ pressed }) => ({ alignSelf: 'center', maxWidth: 340, width: '100%', minHeight: 50,
        borderRadius: 14, backgroundColor: colors.dangerSoft, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 9,
        opacity: busy || pending ? 0.65 : pressed ? 0.8 : 1 })}>
      {pending ? <ActivityIndicator color={colors.danger} /> : <Icon name="log-out" size={18} color={colors.danger} />}
      <Text style={{ color: colors.danger, fontSize: 15, fontWeight: '700' }}>{t("退出登录")}</Text>
    </Pressable>
    {panel === 'profile' && <ProfileSheet onClose={() => setPanel(null)} />}
    {panel === 'password' && <PasswordSheet onClose={() => setPanel(null)} />}
    {panel === 'google' && <GoogleAccountSheet onClose={() => { setPanel(null); google.reload(); }} />}
    {panel === 'appearance' && <AppearanceSheet onClose={() => setPanel(null)} />}
    {panel === 'language' && <LanguageSheet onClose={() => setPanel(null)} />}
    {panel === 'logout' && <Sheet center title="确定退出登录？" busy={pending} onClose={() => setPanel(null)}>
      <Text style={{ color: colors.muted, lineHeight: 23 }}>{t('下次使用时需要重新登录，你的资料和进度会保留。')}</Text>
      <View style={{ flexDirection: 'row', gap: 12 }}>
        <View style={{ flex: 1 }}><Button secondary title={t('取消')} disabled={pending} onPress={() => setPanel(null)} /></View>
        <Pressable accessibilityRole="button" accessibilityLabel={t('退出登录')} disabled={pending}
          onPress={() => { if (!pending) void session.logout(); }} style={{ flex: 1, minHeight: 50, borderRadius: 14, backgroundColor: colors.dangerSoft, alignItems: 'center', justifyContent: 'center' }}>
          <Text style={{ color: colors.danger, fontSize: 15, fontWeight: '700' }}>{t('退出登录')}</Text>
        </Pressable>
      </View>
    </Sheet>}
  </Page>;
}
