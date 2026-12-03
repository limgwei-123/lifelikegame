import type { ComponentRef } from 'react';
import { createContext, useCallback, useContext, useEffect, useRef, useState, useSyncExternalStore, type PropsWithChildren, type RefObject } from 'react';
import type { View } from 'react-native';
import { router } from 'expo-router';
import { useSession } from '../../session/SessionProvider';
import { GuideController } from './controller';
import { guideStore } from './storage';

export interface GuideTargetEntry { node: RefObject<ComponentRef<typeof View> | null>; viewport?: RefObject<ComponentRef<typeof View> | null>; reveal?: () => void; activate?: () => boolean | void; exit?: () => void }
interface GuideContextValue { controller: GuideController; targets: Map<string, GuideTargetEntry>; version: number; register: (id: string, entry: GuideTargetEntry) => () => void; invalidate: () => void; start: () => void }
const Context = createContext<GuideContextValue | null>(null);
export function GuideProvider({ children }: PropsWithChildren) {
  const { user } = useSession();
  const [controller] = useState(() => new GuideController(guideStore, user!.id));
  const targets = useRef(new Map<string, GuideTargetEntry>()).current;
  const [version, setVersion] = useState(0);
  const invalidate = useCallback(() => setVersion(v => v + 1), []);
  const register = useCallback((id: string, entry: GuideTargetEntry) => {
    targets.set(id, entry); invalidate();
    return () => { if (targets.get(id) === entry) { targets.delete(id); invalidate(); } };
  }, [targets, invalidate]);
  const start = useCallback(() => { router.navigate('/'); controller.openTutorial(); }, [controller]);
  useEffect(() => {
    let live = true; controller.activate();
    void controller.restore().then(() => { if (live && controller.getSnapshot().open) router.navigate('/'); });
    return () => { live = false; controller.stop(); };
  }, [controller]);
  return <Context.Provider value={{ controller, targets, version, register, invalidate, start }}>{children}</Context.Provider>;
}
export function useGuide() {
  const context = useContext(Context); if (!context) throw Error('GuideProvider is required');
  const { controller } = context;
  return { ...useSyncExternalStore(controller.subscribe, controller.getSnapshot, controller.getSnapshot), ...context };
}
