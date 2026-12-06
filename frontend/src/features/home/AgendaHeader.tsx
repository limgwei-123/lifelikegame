import { t, useLocale } from '../../i18n';
import { useEffect, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { Icon } from '../../components/ui';
import { CalendarMonth } from '../tasks/Calendar';
import { addDays, shiftMonth, weekday, weekNames, monthLabel } from '../tasks/dates';
import { useTheme } from '../../theme/ThemeProvider';

export function AgendaHeader({ value, today, marked, disabled, onSelect }: {
  value: string; today: string; marked: string[]; disabled: boolean; onSelect: (date: string) => void;
}) {
  useLocale();
  const { colors } = useTheme();
  const [expanded, setExpanded] = useState(false);
  const [visibleDate, setVisibleDate] = useState(value);
  useEffect(() => { setVisibleDate(value); }, [value]);
  const select = (date: string) => { setVisibleDate(date); onSelect(date); };
  const moveMonth = (delta: number) => setVisibleDate(date => shiftMonth(date, delta));
  return <View style={{ gap: 20 }}>
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
      <Text accessibilityRole="header" style={{ color: colors.text, fontSize: 25, fontWeight: '800' }}>{t("待办")}</Text>
      <Pressable accessibilityRole="button" accessibilityLabel={t("回到今天")} disabled={disabled} onPress={() => select(today)} style={{ padding: 12 }}>
        <Text style={{ color: colors.accent, fontSize: 13, fontWeight: '700' }}>{t("今天")}</Text>
      </Pressable>
    </View>
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
    <Pressable accessibilityRole="button" accessibilityLabel={t("展开或收起月历")} aria-expanded={expanded} accessibilityState={{ expanded }} onPress={() => setExpanded(v => !v)}
      style={{ alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 44 }}>
      <Text style={{ color: colors.text, fontSize: 17, fontWeight: '700' }}>{monthLabel(visibleDate)}</Text>
      <Icon name={expanded ? 'chevron-up' : 'chevron-down'} size={17} color={colors.muted} />
    </Pressable>
    {expanded && <View style={{ flexDirection: 'row' }}>
      <Pressable accessibilityRole="button" accessibilityLabel={t("上个月")} disabled={disabled} onPress={() => moveMonth(-1)}
        style={{ padding: 12 }}><Icon name="chevron-left" size={18} color={colors.muted} /></Pressable>
      <Pressable accessibilityRole="button" accessibilityLabel={t("下个月")} disabled={disabled} onPress={() => moveMonth(1)}
        style={{ padding: 12 }}><Icon name="chevron-right" size={18} color={colors.muted} /></Pressable>
    </View>}
    </View>
    {expanded ? <View testID="agenda-month"><CalendarMonth value={value} month={visibleDate} today={today} marked={marked} disabled={disabled} showHeading={false}
      onMove={moveMonth} onSelect={date => { select(date); setExpanded(false); }} /></View>
      : <View style={{ flexDirection: 'row', alignItems: 'center', gap: 2 }}>
        <Pressable accessibilityRole="button" accessibilityLabel={t("上一周")} disabled={disabled} onPress={() => setVisibleDate(date => addDays(date, -7))}
          style={{ paddingVertical: 16, paddingRight: 5 }}><Icon name="chevron-left" size={14} color={colors.muted} /></Pressable>
        {weekNames.map((name, index) => {
          const date = addDays(visibleDate, index - weekday(visibleDate)), selected = date === value;
          return <Pressable key={date} accessibilityRole="button" accessibilityLabel={date} aria-pressed={selected} accessibilityState={{ selected }} disabled={disabled}
            onPress={() => select(date)} style={{ flex: 1, alignItems: 'center', gap: 9, paddingVertical: 10, borderRadius: 14, backgroundColor: selected ? colors.accent : 'transparent' }}>
            <Text style={{ color: selected ? colors.accentText : colors.muted, fontSize: 11 }}>{t(name)}</Text>
            <Text style={{ color: selected ? colors.accentText : date === today ? colors.accent : colors.text, fontSize: 17, fontWeight: '700' }}>{Number(date.slice(8))}</Text>
            <View style={{ width: 4, height: 4, borderRadius: 2, backgroundColor: marked.includes(date) ? selected ? colors.accentText : colors.accent : 'transparent' }} />
          </Pressable>;
        })}
        <Pressable accessibilityRole="button" accessibilityLabel={t("下一周")} disabled={disabled} onPress={() => setVisibleDate(date => addDays(date, 7))}
          style={{ paddingVertical: 16, paddingLeft: 5 }}><Icon name="chevron-right" size={14} color={colors.muted} /></Pressable>
      </View>}
  </View>;
}
