import { t, useLocale } from '../../i18n';
import type { ComponentRef } from 'react';
import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { BackHandler, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Button, Card } from '../../components/ui';
import { useTheme } from '../../theme/ThemeProvider';
import { useGuide } from './GuideProvider';
import { cutoutRect, intersectRect, tooltipSpace, tooltipTop, type Rect } from './geometry';
import { tutorialSteps } from './steps';
import { useCoachFocus } from './useCoachFocus';

export function GuideOverlay({ scope }: { scope: 'page' | 'task' }) {
  useLocale();
  const guide = useGuide(), { colors } = useTheme();
  const root = useRef<ComponentRef<typeof View>>(null);
  const panel = useRef<ComponentRef<typeof View>>(null);
  const [host, setHost] = useState<Rect | null>(null), [hole, setHole] = useState<Rect | null>(null), [panelHeight, setPanelHeight] = useState(225);
  const step = tutorialSteps[guide.step], active = guide.open && step.scope === scope;
  const current = guide.targets.get(step.target);
  useCoachFocus(active && !!hole, current?.node, panel, guide.controller);
  const close = () => { if (step.scope === 'task') current?.exit?.(); void guide.controller.close(); };
  useEffect(() => {
    if (!active) return;
    const back = BackHandler.addEventListener('hardwareBackPress', () => { close(); return true; });
    const key = (event: KeyboardEvent) => { if (event.key === 'Escape') close(); };
    if (Platform.OS === 'web') document.addEventListener('keydown', key);
    return () => { back.remove(); if (Platform.OS === 'web') document.removeEventListener('keydown', key); };
  }, [active, guide.step, current]);
  useEffect(() => {
    setHole(null);
  }, [active, guide.step]);
  useEffect(() => {
    if (!active || !host || !current) { setHole(null); return; }
    let live = true; current.reveal?.();
    const measure = () => current.node.current?.measureInWindow((x, y, width, height) => {
      const target = { x, y, width, height };
      if (current.viewport?.current) current.viewport.current.measureInWindow((x, y, width, height) => {
        const clipped = intersectRect(target, { x, y, width, height });
        if (live) setHole(clipped ? cutoutRect(clipped, host) : null);
      });
      else if (live) setHole(cutoutRect(target, host));
    });
    const delayed = setTimeout(measure, 100), interval = setInterval(measure, 180);
    return () => { live = false; clearTimeout(delayed); clearInterval(interval); };
  }, [active, guide.step, guide.version, current, host]);
  if (!active) return null;
  const width = host?.width || 320, height = host?.height || 640, panelWidth = Math.min(330, width - 32);
  const maxPanel = hole ? Math.max(1, Math.min(height - 32, tooltipSpace(hole, height))) : height - 32;
  const top = hole ? tooltipTop(hole, height, panelHeight) : Math.max(16, height - panelHeight - 24);
  const left = hole ? Math.max(16, Math.min(hole.x + hole.width / 2 - panelWidth / 2, width - panelWidth - 16)) : (width - panelWidth) / 2;
  const shade = { position: 'absolute' as const, backgroundColor: 'rgba(12,20,36,0.68)' };
  const move = (direction: 1 | -1) => {
    // The real task action opens the form and advances the coach itself.
    if (direction === 1 && step.interactive) { current?.activate?.(); return; }
    if (step.scope === 'task') current?.exit?.();
    const destination = tutorialSteps[guide.step + direction];
    if (direction === 1 && !destination) {
      void guide.controller.next().then(() => router.navigate('/')); return;
    }
    if (destination?.scope === 'task' && guide.targets.get('home-add-task')?.activate?.() === false) return;
    else if (destination) router.navigate(destination.target === 'reward-add' ? '/me/rewards' : '/', { withAnchor: true });
    if (direction === 1) void guide.controller.next(); else guide.controller.previous();
  };
  return <View ref={root} pointerEvents="box-none" accessibilityViewIsModal style={[StyleSheet.absoluteFill, { zIndex: 1000, elevation: 1000 }]}
    onLayout={() => root.current?.measureInWindow((x, y, width, height) => setHost(old => old?.x === x && old?.y === y && old?.width === width && old?.height === height ? old : { x, y, width, height }))}>
    {hole ? <>
      <Pressable accessible={false} style={[shade, { top: 0, left: 0, right: 0, height: hole.y }]} />
      <Pressable accessible={false} style={[shade, { top: hole.y, left: 0, width: hole.x, height: hole.height }]} />
      <Pressable accessible={false} style={[shade, { top: hole.y, left: hole.x + hole.width, right: 0, height: hole.height }]} />
      <Pressable accessible={false} style={[shade, { top: hole.y + hole.height, bottom: 0, left: 0, right: 0 }]} />
      <View testID="tutorial-highlight" pointerEvents="none" style={{ position: 'absolute', left: hole.x, top: hole.y, width: hole.width, height: hole.height, borderRadius: 14, borderWidth: 2, borderColor: colors.accent }} />
    </> : <Pressable accessible={false} style={[shade, StyleSheet.absoluteFill]} />}
    <View ref={panel} role="dialog" aria-label={t("新手教学")} accessibilityLabel={t("新手教学")} style={{ position: 'absolute', top, left, width: panelWidth }}
      onLayout={event => setPanelHeight(event.nativeEvent.layout.height)}>
      <Card style={{ padding: 0, borderRadius: 20, overflow: 'hidden' }}><ScrollView style={{ maxHeight: maxPanel }} contentContainerStyle={{ padding: 18, gap: 12 }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
          <Text accessibilityLiveRegion="polite" style={{ color: colors.accent, fontSize: 11, fontWeight: '700' }}>{t("新手教学 ·")}{guide.step + 1} / {tutorialSteps.length}</Text>
          <Pressable accessibilityRole="button" accessibilityLabel={t("关闭教学")} onPress={close} style={{ padding: 8 }}><Text style={{ color: colors.muted }}>×</Text></Pressable>
        </View>
        <Text accessibilityRole="header" style={{ color: colors.text, fontSize: 18, fontWeight: '800' }}>{hole ? t(step.title) : t("正在定位操作区域…")}</Text>
        <Text style={{ color: colors.muted, lineHeight: 22, fontSize: 13 }}>{t(step.description)}</Text>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <Pressable accessibilityRole="button" accessibilityLabel={t("跳过教学")} onPress={close} style={{ padding: 9 }}><Text style={{ color: colors.muted, fontSize: 12 }}>{t("跳过")}</Text></Pressable>
          {!!guide.step && <Pressable accessibilityRole="button" accessibilityLabel={t("上一步")} onPress={() => move(-1)} style={{ padding: 9 }}><Text style={{ color: colors.muted, fontSize: 12 }}>{t("上一步")}</Text></Pressable>}
          <View style={{ flex: 1 }} />
          <Button title={guide.step === tutorialSteps.length - 1 ? t("开始使用") : t("下一步")} disabled={!hole} onPress={() => move(1)} />
        </View>
      </ScrollView></Card>
    </View>
  </View>;
}
