import { t, useLocale } from '../i18n';
import type { ComponentRef } from 'react';
import { router } from 'expo-router';
import { Pressable, ScrollView, Text, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { PropsWithChildren, ReactNode } from 'react';
import { useCallback, useMemo, useRef, useState } from 'react';
import { Brand, Icon } from './ui';
import { useTheme } from '../theme/ThemeProvider';
import { useSession } from '../session/SessionProvider';
import { useHome } from '../features/home/HomeProvider';
import { useGuide } from '../features/onboarding/GuideProvider';
import { GuideScrollContext, GuideTarget } from '../features/onboarding/GuideTarget';
import { StreakSheet } from '../features/home/StreakSheet';

export function Page({ title, children, footer }: PropsWithChildren<{ title: string; footer?: ReactNode }>) {
  useLocale();
  const { colors } = useTheme();
  const { width } = useWindowDimensions();
  const wide = width >= 900, narrow = width < 360;
  const insets = useSafeAreaInsets();
  const { user } = useSession();
  const { data } = useHome();
  const guide = useGuide();
  const [streakOpen, setStreakOpen] = useState(false);
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null), content = useRef<ComponentRef<typeof View>>(null);
  const reveal = useCallback((node: ComponentRef<typeof View>) => {
    if (content.current) node.measureLayout(content.current, (_x, y) => scroll.current?.scrollTo({ y: Math.max(0, y - 70), animated: false }), () => {});
  }, []);
  const guideScroll = useMemo(() => ({ reveal }), [reveal]);
  return <View testID={`page-${title}`} style={{ flex: 1, backgroundColor: colors.background }}>
    <View style={{ paddingTop: Math.max(20, insets.top + 12), paddingBottom: 20, paddingHorizontal: wide ? 40 : narrow ? 16 : 22,
      flexDirection: 'row', flexWrap: 'wrap', columnGap: 12, rowGap: 4, alignItems: 'center', justifyContent: 'space-between', borderBottomWidth: 1, borderColor: colors.border }}>
      {wide ? <Text style={{ fontSize: 17, fontWeight: '700', color: colors.text }}>{t(title)}</Text> : <Brand />}
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: narrow ? 6 : 10, marginLeft: 'auto' }}>
      {data && <Pressable accessibilityRole="button" accessibilityLabel={t("连续行动 {0} 天", [data.progress.current_streak])} accessibilityHint={t("查看行动月历")} onPress={() => setStreakOpen(true)} style={{ minHeight: 40, flexDirection: 'row', alignItems: 'center', gap: 5 }}>
        <Text accessible={false} style={{ fontSize: 17 }}>🔥</Text>
        <Text style={{ color: colors.text, fontSize: 13, fontWeight: '700' }}>{data.progress.current_streak}{t("天")}</Text>
      </Pressable>}
      <GuideTarget id="header-rewards"><Pressable accessibilityRole="button" accessibilityLabel={t("积分 {0}", [user?.current_value ?? 0])} accessibilityHint={t("查看奖励")} onPress={() => {
        if (guide.open && guide.step === 4) void guide.controller.next();
        router.navigate('/me/rewards', { withAnchor: true });
      }} style={{ minHeight: 40, flexDirection: 'row', alignItems: 'center', gap: 7 }}>
        <Icon name="award" size={18} color={colors.accent} />
        <Text style={{ color: colors.text, fontSize: 13, fontWeight: '700' }}>{user?.current_value ?? 0}</Text>
      </Pressable></GuideTarget>
      <Pressable accessibilityRole="button" accessibilityLabel={t("打开新手教学")} disabled={!guide.ready} onPress={guide.start}
        style={{ minWidth: 40, minHeight: 40, alignItems: 'center', justifyContent: 'center' }}>
        <Icon name="help-circle" size={21} color={colors.muted} />
      </Pressable>
      </View>
    </View>
    <ScrollView ref={scroll} contentContainerStyle={{ padding: wide ? 40 : 22, paddingBottom: 36, flexGrow: 1 }}>
      <GuideScrollContext.Provider value={guideScroll}><View ref={content} collapsable={false} style={{ width: '100%', maxWidth: 960, alignSelf: 'center', gap: 24 }}>{children}</View></GuideScrollContext.Provider>
    </ScrollView>
    {footer && <View style={{ paddingHorizontal: wide ? 40 : 22, paddingTop: 12, paddingBottom: 16, borderTopWidth: 1, borderColor: colors.border }}>
      <View style={{ maxWidth: 960, width: '100%', alignSelf: 'center' }}>{footer}</View>
    </View>}
    {streakOpen && data && <StreakSheet onClose={() => setStreakOpen(false)} />}
  </View>;
}
