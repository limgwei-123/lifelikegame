import { t, useLocale } from '../i18n';
import { useTheme } from '../theme/ThemeProvider';
import type { GoalSelectProps } from './GoalSelect.types';

export function GoalSelect({ goals, value, onChange, disabled }: GoalSelectProps) {
  useLocale();
  const { colors } = useTheme();
  return <select aria-label={t("目标（选填）")} value={value === null ? '' : String(value)} disabled={disabled}
    onChange={event => onChange(event.target.value === '' ? null : Number(event.target.value))}
    style={{ boxSizing: 'border-box', width: '100%', minHeight: 50, padding: '12px', borderRadius: 12, border: `1px solid ${colors.border}`,
      backgroundColor: colors.surface, color: colors.text, fontFamily: 'inherit', fontSize: 14, cursor: disabled ? 'default' : 'pointer', opacity: disabled ? 0.5 : 1 }}>
    <option value="">{t("不关联目标")}</option>
    {value !== null && !goals.some(g => g.id === value) && <option value={String(value)} disabled>{t("目标已不可用")}</option>}
    {goals.map(goal => <option key={goal.id} value={String(goal.id)}>{goal.title}</option>)}
  </select>;
}
