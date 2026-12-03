import { t, useLocale } from '../../i18n';
import { useEffect, type ComponentRef, type RefObject } from 'react';
import { AccessibilityInfo, type View } from 'react-native';
import type { GuideController } from './controller';

export function useCoachFocus(active: boolean, _target: RefObject<ComponentRef<typeof View> | null> | undefined, _panel: RefObject<ComponentRef<typeof View> | null>, _controller: GuideController) {
  const { locale } = useLocale();
  useEffect(() => { if (active) AccessibilityInfo.announceForAccessibility(t('新手教学，可使用教学按钮继续或跳过。')); }, [active, locale]);
}
