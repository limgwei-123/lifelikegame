import { t, useLocale } from '../i18n';
import { useState } from 'react';
import { Pressable, Text } from 'react-native';
import { useTheme } from '../theme/ThemeProvider';
import { Sheet } from './Sheet';
import { Icon } from './ui';
import type { GoalSelectProps } from './GoalSelect.types';

export function GoalSelect({ goals, value, onChange, disabled }: GoalSelectProps) {
  useLocale();
  const { colors } = useTheme(); const [open, setOpen] = useState(false);
  const selectedTitle = value === null ? t("不关联目标") : goals.find(g => g.id === value)?.title || t("目标已不可用");
  return <>
    <Pressable accessibilityRole="button" accessibilityLabel={t("目标（选填）")} accessibilityValue={{ text: selectedTitle }} accessibilityState={{ expanded: open, disabled }} disabled={disabled} onPress={() => setOpen(true)}
      style={{ minHeight: 50, borderRadius: 12, borderWidth: 1, borderColor: colors.border, padding: 14, flexDirection: 'row', alignItems: 'center', gap: 10, opacity: disabled ? 0.5 : 1 }}>
      <Icon name="flag" color={colors.muted} size={17} /><Text style={{ flex: 1, color: colors.text, fontSize: 14 }}>{selectedTitle}</Text>
      <Icon name="chevron-down" color={colors.muted} size={18} />
    </Pressable>
    {open && <Sheet title="选择目标" onClose={() => setOpen(false)} busy={disabled}>
      {[{ id: null, title: t("不关联目标") }, ...goals].map(goal => <Pressable key={goal.id ?? 'none'} accessibilityRole="radio" accessibilityLabel={goal.title} accessibilityState={{ checked: value === goal.id, disabled }}
        disabled={disabled} onPress={() => { onChange(goal.id); setOpen(false); }} style={{ paddingVertical: 16, flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <Text style={{ flex: 1, color: value === goal.id ? colors.accent : colors.text, fontSize: 15 }}>{goal.title}</Text>
        <Icon name={value === goal.id ? 'check-circle' : 'circle'} size={20} color={value === goal.id ? colors.accent : colors.muted} />
      </Pressable>)}
    </Sheet>}
  </>;
}
