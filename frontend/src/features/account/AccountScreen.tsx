import { t, useLocale } from '../../i18n';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Pressable, Text, View } from 'react-native';
import { Page } from '../../components/Page';
import { Card, Icon, Message, type IconName } from '../../components/ui';
import { useSession } from '../../session/SessionProvider';
import { useTheme } from '../../theme/ThemeProvider';
import { useHome } from '../home/HomeProvider';
import { AppearanceSheet } from './AppearanceSheet';
import { LanguageSheet } from './LanguageSheet';
import { PasswordSheet } from './PasswordSheet';
import { ProfileSheet } from './ProfileSheet';
import { UserAvatar } from './UserAvatar';

export function AccountScreen() {
  const { preference } = useLocale();
  const { user, controller: session, pending } = useSession();
  const { colors, preferences } = useTheme();
  const { busy, error, notice, controller } = useHome();
  const [panel, setPanel] = useState<'profile' | 'password' | 'appearance' | 'language' | null>(null);
  useFocusEffect(useCallback(() => { void controller.refresh(); }, [controller]));
  const open = (value: typeof panel) => { controller.clearMessages(); setPanel(value); };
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
    <Pressable testID="profile-card" accessibilityRole="button" accessibilityLabel={t("个人资料")} accessibilityHint={t("编辑昵称、头像与时区")}
      disabled={busy || pending} onPress={() => open('profile')} style={({ pressed }) => ({ opacity: pressed || busy || pending ? 0.65 : 1 })}>
    <Card style={{ gap: 20 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 18 }}>
        <UserAvatar avatarKey={user?.avatar_key} size={72} />
        <View style={{ flex: 1, gap: 8 }}>
          <Text testID="profile-name" style={{ color: colors.text, fontSize: 22, fontWeight: '800' }}>{user?.display_name || t("冒险者")}</Text>
          <Text selectable style={{ color: colors.muted, fontSize: 13 }}>{user?.email}</Text>
        </View>
      </View>
      <View style={{ height: 1, backgroundColor: colors.border }} />
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 7 }}><Icon name="globe" size={14} color={colors.muted} />
        <Text testID="profile-timezone" numberOfLines={1} style={{ flex: 1, color: colors.muted, fontSize: 12 }}>{user?.timezone}</Text>
        <Icon name="edit-3" size={14} color={colors.accent} /><Text style={{ color: colors.accent, fontSize: 12, fontWeight: '600' }}>{t("编辑资料")}</Text>
      </View>
    </Card>
    </Pressable>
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
      onPress={() => { void session.logout(); }} style={({ pressed }) => ({ alignSelf: 'center', maxWidth: 340, width: '100%', minHeight: 50,
        borderRadius: 14, backgroundColor: colors.dangerSoft, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 9,
        opacity: busy || pending ? 0.65 : pressed ? 0.8 : 1 })}>
      {pending ? <ActivityIndicator color={colors.danger} /> : <Icon name="log-out" size={18} color={colors.danger} />}
      <Text style={{ color: colors.danger, fontSize: 15, fontWeight: '700' }}>{t("退出登录")}</Text>
    </Pressable>
    {panel === 'profile' && <ProfileSheet onClose={() => setPanel(null)} />}
    {panel === 'password' && <PasswordSheet onClose={() => setPanel(null)} />}
    {panel === 'appearance' && <AppearanceSheet onClose={() => setPanel(null)} />}
    {panel === 'language' && <LanguageSheet onClose={() => setPanel(null)} />}
  </Page>;
}
