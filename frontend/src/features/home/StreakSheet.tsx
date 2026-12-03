import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, Text, View } from 'react-native';
import type { Activity } from '../../api/activity';
import { Sheet } from '../../components/Sheet';
import { Button, Icon, Message } from '../../components/ui';
import { useTheme } from '../../theme/ThemeProvider';
import { monthGrid, shiftMonth, weekNames } from '../tasks/dates';
import { useHome } from './HomeProvider';

export function StreakSheet({ onClose }: { onClose: () => void }) {
  const { colors } = useTheme(), { data, controller } = useHome();
  const [month, setMonth] = useState(data!.progress.today);
  const [activity, setActivity] = useState<Activity | null>(null), [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true), [retry, setRetry] = useState(0);
  useEffect(() => {
    let live = true; setLoading(true); setActivity(null); setError(null);
    void controller.readActivity(Number(month.slice(0, 4)), Number(month.slice(5, 7))).then(result => {
      if (live) { setActivity(result); if (!result) setError('无法读取行动记录，请重试。'); }
    }).catch(failure => { if (live) setError(failure instanceof Error ? failure.message : '无法读取行动记录，请重试。'); })
      .finally(() => { if (live) setLoading(false); });
    return () => { live = false; };
  }, [controller, month, retry]);
  const active = new Set(activity?.active_dates);
  return <Sheet title="连续行动" onClose={onClose}>
    {loading ? <ActivityIndicator accessibilityLabel="加载行动记录" color={colors.accent} /> : activity && <View style={{ alignItems: 'center', gap: 9 }}>
      <Text style={{ fontSize: 32 }}>🔥</Text>
      <Text style={{ color: colors.text, fontSize: 26, fontWeight: '800' }}>连续 {activity.current_streak} 天</Text>
      <Text testID="streak-start" style={{ color: colors.muted, fontSize: 13 }}>{activity.current_streak_started_on ? `从 ${activity.current_streak_started_on} 开始` : '完成一件任务，点亮新的连续行动'}</Text>
      <Text style={{ color: colors.muted, fontSize: 12 }}>最长连续 {activity.longest_streak} 天</Text>
    </View>}
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
      <Pressable accessibilityRole="button" accessibilityLabel="上个月" disabled={loading} onPress={() => setMonth(shiftMonth(month, -1))} style={{ padding: 12 }}><Icon name="chevron-left" /></Pressable>
      <Text style={{ color: colors.text, fontSize: 16, fontWeight: '700' }}>{month.slice(0, 4)}年 {Number(month.slice(5, 7))}月</Text>
      <Pressable accessibilityRole="button" accessibilityLabel="下个月" disabled={loading} onPress={() => setMonth(shiftMonth(month, 1))} style={{ padding: 12 }}><Icon name="chevron-right" /></Pressable>
    </View>
    <Message text={error} />
    {!loading && error && <Button title="重试" secondary onPress={() => setRetry(v => v + 1)} />}
    {activity && <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
      {weekNames.map(name => <View key={name} style={{ width: '14.2857%', alignItems: 'center', paddingBottom: 8 }}><Text style={{ color: colors.muted, fontSize: 12 }}>{name}</Text></View>)}
      {monthGrid(month).map((date, index) => <View key={date || `blank-${index}`} style={{ width: '14.2857%', alignItems: 'center', height: 60, justifyContent: 'center', gap: 4,
        backgroundColor: date === activity.today ? colors.accentSoft : 'transparent', borderRadius: 12 }}
        accessibilityLabel={date ? `${date} ${active.has(date) ? '已行动' : '未行动'}` : undefined}>
        {date && <><Text style={{ color: colors.text, fontSize: 12 }}>{Number(date.slice(8))}</Text>
          {active.has(date) ? <Text testID={`activity-${date}`} style={{ fontSize: 18 }}>🔥</Text> : <Icon name="circle" size={15} color={colors.border} />}</>}
      </View>)}
    </View>}
    <Text style={{ color: colors.muted, fontSize: 12, textAlign: 'center', lineHeight: 20 }}>每天完成至少一个任务，就能点亮当天的火焰。</Text>
  </Sheet>;
}
