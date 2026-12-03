import type { ComponentRef } from 'react';
import { useFocusEffect } from 'expo-router';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, type PropsWithChildren } from 'react';
import { View, type ViewStyle } from 'react-native';
import { useGuide } from './GuideProvider';

export const GuideScrollContext = createContext<{ reveal: (node: ComponentRef<typeof View>) => void; viewport?: React.RefObject<ComponentRef<typeof View> | null> } | null>(null);
export function useGuideTarget(id: string, options: { always?: boolean; activate?: () => boolean | void; exit?: () => void } = {}) {
  const node = useRef<ComponentRef<typeof View>>(null), latest = useRef(options); latest.current = options;
  const { register } = useGuide(); const reveal = useContext(GuideScrollContext);
  const entry = useMemo(() => ({ node, viewport: reveal?.viewport, reveal: () => { if (node.current) reveal?.reveal(node.current); },
    activate: () => latest.current.activate?.(), exit: () => latest.current.exit?.() }), [reveal]);
  useFocusEffect(useCallback(() => { if (!options.always) return register(id, entry); }, [id, entry, register, options.always]));
  useEffect(() => { if (options.always) return register(id, entry); }, [id, entry, register, options.always]);
  return { ref: node };
}
export function GuideTarget({ id, children, style, activate, exit }: PropsWithChildren<{ id: string; style?: ViewStyle; activate?: () => void; exit?: () => void }>) {
  const target = useGuideTarget(id, { activate, exit });
  return <View {...target} collapsable={false} style={style}>{children}</View>;
}
