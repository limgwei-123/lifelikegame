import { t, useLocale } from '../../i18n';
import { useRef, type ComponentRef } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { Card, Icon } from '../../components/ui';
import { useTheme } from '../../theme/ThemeProvider';
import { useHome } from './HomeProvider';
import { goalCounts } from './goals';
import type { TaskInstance } from '../../api/tasks';
import { useHorizontalDrag } from '../../components/useHorizontalDrag';

export function GoalStrip({ value, onChange, onCreate, rows, disabled, ready }: { value: number | null; onChange: (id: number | null) => void; onCreate: () => void; rows: TaskInstance[]; disabled: boolean; ready: boolean }) {
  useLocale();
  const { colors } = useTheme(); const { data } = useHome();
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  useHorizontalDrag(scroll, data?.goals.length ?? 0);
  if (!data) return null;
  return <Card style={{ padding: 16, gap: 12 }}>
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
      <Icon name="flag" size={15} color={colors.accent} /><Text style={{ flex: 1, color: colors.text, fontWeight: '700', fontSize: 15 }}>{t("我的目标")}</Text>
      <Text style={{ color: colors.muted, fontSize: 10 }}>{t("当前清单")}</Text>
      <Pressable accessibilityRole="button" accessibilityLabel={t("新增目标")} onPress={onCreate} disabled={disabled} style={{ padding: 8, flexDirection: 'row', alignItems: 'center', gap: 4 }}>
        <Icon name="plus" size={14} color={colors.accent} /><Text style={{ color: colors.accent, fontSize: 12 }}>{t("新建")}</Text>
      </Pressable>
    </View>
    {!data.goals.length ? <Text style={{ color: colors.muted, fontSize: 12, paddingBottom: 4 }}>{t("给想坚持的事一个小目标，也可以先记普通待办。")}</Text> : <ScrollView ref={scroll} testID="goal-scroll" horizontal showsHorizontalScrollIndicator
      accessibilityHint={t('左右滑动查看更多目标')} contentContainerStyle={{ gap: 8, paddingBottom: 4 }}>
      <Pressable accessibilityRole="button" accessibilityLabel={t("筛选全部任务")} aria-pressed={value === null} disabled={disabled} onPress={() => onChange(null)}
        style={{ paddingHorizontal: 14, minHeight: 58, justifyContent: 'center', borderRadius: 13, backgroundColor: value === null ? colors.accentSoft : colors.mutedSurface }}>
        <Text style={{ color: value === null ? colors.accent : colors.muted, fontSize: 12, fontWeight: '700' }}>{t("全部")}</Text>
      </Pressable>
      {data.goals.map(goal => {
        const counts = goalCounts(rows, data.tasks, goal.id), selected = value === goal.id;
        return <Pressable key={goal.id} accessibilityRole="button" accessibilityLabel={t("筛选目标 {0}", [goal.title])} accessibilityHint={t("查看当前清单中关联此目标的任务")} aria-pressed={selected}
          disabled={disabled} onPress={() => onChange(goal.id)} style={{ width: 130, padding: 11, gap: 7, borderRadius: 13, backgroundColor: selected ? colors.accentSoft : colors.mutedSurface }}>
          <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}><Text numberOfLines={1} style={{ flex: 1, color: selected ? colors.accent : colors.text, fontSize: 12, fontWeight: '700' }}>{goal.title}</Text>
            <Text style={{ color: colors.muted, fontSize: 10 }}>{ready ? `${counts.done}/${counts.total}` : '—'}</Text></View>
          <View style={{ height: 3, backgroundColor: colors.border, borderRadius: 2 }}><View style={{ height: 3, width: `${ready && counts.total ? counts.done / counts.total * 100 : 0}%`, backgroundColor: colors.accent, borderRadius: 2 }} /></View>
        </Pressable>;
      })}
    </ScrollView>}
  </Card>;
}
