import { t, useLocale } from '../i18n';
import { KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, Text, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useCallback, useEffect, useMemo, useRef, useState, type ComponentRef, type PropsWithChildren } from 'react';
import { useTheme } from '../theme/ThemeProvider';
import { Icon } from './ui';
import { GuideOverlay } from '../features/onboarding/GuideOverlay';
import { GuideScrollContext } from '../features/onboarding/GuideTarget';
import { useGuide } from '../features/onboarding/GuideProvider';

function browserFrame() {
  const viewport = window.visualViewport;
  return { width: viewport?.width ?? window.innerWidth, height: viewport?.height ?? window.innerHeight,
    left: viewport?.offsetLeft ?? 0, top: viewport?.offsetTop ?? 0 };
}

export function Sheet({ title, onClose, busy = false, children, guideHost = false, translateTitle = true, center = false }: PropsWithChildren<{ title: string; onClose: () => void; busy?: boolean; guideHost?: boolean; translateTitle?: boolean; center?: boolean }>) {
  useLocale();
  const { colors } = useTheme();
  const dimensions = useWindowDimensions();
  const [frame, setFrame] = useState(() => Platform.OS === 'web' && typeof window !== 'undefined' ? browserFrame() : null);
  useEffect(() => {
    if (Platform.OS !== 'web') return;
    const measure = () => setFrame(browserFrame());
    const viewport = window.visualViewport;
    measure(); window.addEventListener('resize', measure);
    viewport?.addEventListener('resize', measure); viewport?.addEventListener('scroll', measure);
    return () => { window.removeEventListener('resize', measure); viewport?.removeEventListener('resize', measure); viewport?.removeEventListener('scroll', measure); };
  }, []);
  const wide = (frame?.width ?? dimensions.width) >= 700;
  const centered = center || wide || Platform.OS === 'web';
  const insets = useSafeAreaInsets();
  const topGap = Math.max(insets.top + 12, centered ? 24 : 12), bottomGap = centered ? 24 : 0;
  const maxHeight = Math.max(1, (frame?.height ?? dimensions.height) - topGap - bottomGap);
  const guide = useGuide();
  const coaching = guideHost && guide.open && guide.step === 1;
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null), content = useRef<ComponentRef<typeof View>>(null), viewport = useRef<ComponentRef<typeof View>>(null);
  const reveal = useCallback((node: ComponentRef<typeof View>) => {
    if (content.current) node.measureLayout(content.current, (_x, y) => scroll.current?.scrollTo({ y: Math.max(0, y - 20), animated: false }), () => {});
  }, []);
  const guideScroll = useMemo(() => ({ reveal, viewport }), [reveal]);
  const close = () => { if (!busy) onClose(); };
  return <Modal transparent visible animationType="fade" onRequestClose={close}>
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : center ? 'height' : undefined}
      style={{ ...(frame ? { position: 'absolute', ...frame } : { flex: 1 }), justifyContent: centered ? 'center' : 'flex-end', alignItems: 'center',
        paddingHorizontal: wide ? 24 : centered ? 12 : 0, paddingTop: topGap, paddingBottom: bottomGap }}>
      <Pressable accessibilityLabel={t("关闭弹窗背景")} onPress={close} disabled={busy}
        style={{ position: 'absolute', top: 0, bottom: 0, left: 0, right: 0, backgroundColor: 'rgba(15,25,45,0.4)' }} />
      <View role="dialog" aria-modal accessibilityLabel={translateTitle ? t(title) : title} accessibilityViewIsModal accessibilityElementsHidden={Platform.OS !== 'web' && coaching} importantForAccessibility={Platform.OS !== 'web' && coaching ? 'no-hide-descendants' : 'auto'} style={{ width: '100%', maxWidth: 540, maxHeight, flexShrink: 1, minHeight: 0, backgroundColor: colors.surface,
        borderRadius: 26, borderBottomLeftRadius: centered ? 26 : 0, borderBottomRightRadius: centered ? 26 : 0, overflow: 'hidden' }}>
        <View style={{ flexShrink: 0, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingLeft: 24, paddingRight: 12,
          paddingVertical: 12, borderBottomWidth: 1, borderColor: colors.border }}>
          <Text accessibilityRole="header" style={{ fontSize: 19, fontWeight: '800', color: colors.text }}>{translateTitle ? t(title) : title}</Text>
          <Pressable accessibilityRole="button" accessibilityLabel={t("关闭")} disabled={busy} onPress={close}
            style={{ padding: 14, opacity: busy ? 0.4 : 1 }}><Icon name="x" size={20} color={colors.muted} /></Pressable>
        </View>
        <View ref={viewport} collapsable={false} style={{ flexShrink: 1, minHeight: 0 }}>
          <ScrollView ref={scroll} style={{ flexShrink: 1, minHeight: 0 }} keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 24, paddingBottom: Math.max(24, insets.bottom + 16) }}>
            <GuideScrollContext.Provider value={guideScroll}><View ref={content} collapsable={false} style={{ gap: 20 }}>{children}</View></GuideScrollContext.Provider>
          </ScrollView>
        </View>
      </View>
      {guideHost && <GuideOverlay scope="task" />}
    </KeyboardAvoidingView>
  </Modal>;
}
