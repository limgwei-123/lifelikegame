import { t, useLocale } from '../../i18n';
import { router, useFocusEffect, useIsFocused } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, Text, View } from 'react-native';
import type { Task, TaskInstance, TaskSchedule } from '../../api/tasks';
import { Page } from '../../components/Page';
import { Sheet } from '../../components/Sheet';
import { Button, Card, Icon, Message } from '../../components/ui';
import { useTheme } from '../../theme/ThemeProvider';
import { AgendaHeader } from './AgendaHeader';
import { agendaGroups } from './agenda';
import { TaskForm } from '../tasks/TaskForm';
import { TaskCard } from '../tasks/TaskCard';
import { addDays, fullDateLabel } from '../tasks/dates';
import { completionLevels, visibleInstances } from '../tasks/model';
import { useHome } from './HomeProvider';
import { BossCard } from '../adventure/BossCard';
import { useGuide } from '../onboarding/GuideProvider';
import { GuideTarget } from '../onboarding/GuideTarget';
import { ManagementEditor } from '../management/ManagementEditor';
import { GoalStrip } from './GoalStrip';
import { goalRows } from './goals';

type Editor = { task?: Task; schedule?: TaskSchedule; scheduleOnly?: boolean; initialGoalId?: number | null };
export function HomeScreen({ upcomingView = false }: { upcomingView?: boolean }) {
  useLocale();
  const focused = useIsFocused();
  const { colors } = useTheme();
  const guide = useGuide();
  const { data, feedback, selectedDate, loading, busy, error, notice, controller } = useHome();
  const [editor, setEditor] = useState<Editor | null>(null);
  const [menu, setMenu] = useState<Task | null>(null);
  const [deleting, setDeleting] = useState<Task | null>(null);
  const [scoring, setScoring] = useState<TaskInstance | null>(null);
  const [paused, setPaused] = useState(false);
  const [selectedGoal, setSelectedGoal] = useState<number | null>(null), [goalEditor, setGoalEditor] = useState(false);
  useEffect(() => { if (selectedGoal !== null && data && !data.goals.some(g => g.id === selectedGoal)) setSelectedGoal(null); }, [data?.goals, selectedGoal]);
  useFocusEffect(useCallback(() => { void (upcomingView ? controller.showUpcoming() : controller.showToday()); }, [controller, upcomingView]));
  const locked = busy || loading;
  const select = (date: string) => { if (!busy) void controller.selectDate(date); };
  const selected = upcomingView ? selectedDate || data?.progress.today : data?.progress.today;
  const dateReady = data?.date === selected && (!upcomingView || data?.agenda?.start === selected);
  const rows = data && selected && dateReady ? visibleInstances(selected, data.progress.today, data.day, data.pending, data.tasks) : [];
  const groups = upcomingView && data?.agenda && data.agenda.start === selected && dateReady ? agendaGroups(data.agenda.rows, data.tasks, selected!) : [];
  const filtered = upcomingView ? groups.flatMap(g => g.items) : data ? goalRows(rows, data.tasks, selectedGoal) : rows;
  const todo = filtered.filter(i => i.status === 'todo'), done = filtered.filter(i => i.status === 'done');
  const pausedTasks = data?.tasks.filter(t => !t.is_active && (selectedGoal === null || t.goal_id === selectedGoal)) || [];
  const openTask = () => { if (locked || !data) return false; setEditor({ initialGoalId: guide.open ? null : selectedGoal }); if (guide.open && guide.step === 0) void guide.controller.next(); return true; };
  const scoringTask = data?.tasks.find(t => t.id === scoring?.task_id);
  const complete = (task: Task, item: TaskInstance) => {
    const levels = completionLevels(task, item);
    if (levels.length > 1) setScoring(item);
    else void controller.complete(item, task.goal_id !== null ? levels[0]?.[0] : undefined);
  };
  const action = (label: string, icon: 'edit-3' | 'repeat' | 'pause' | 'play' | 'trash-2', fn: () => void) =>
    <Pressable accessibilityRole="button" accessibilityLabel={label} disabled={locked} onPress={fn}
      style={{ flexDirection: 'row', alignItems: 'center', gap: 13, paddingVertical: 14, opacity: locked ? 0.5 : 1 }}>
      <Icon name={icon} color={icon === 'trash-2' ? colors.danger : colors.text} />
      <Text style={{ color: icon === 'trash-2' ? colors.danger : colors.text, fontSize: 15 }}>{label}</Text>
    </Pressable>;
  const taskRow = (item: TaskInstance) => {
    const task = data!.tasks.find(t => t.id === item.task_id);
    if (!task) return <View key={item.id} testID={`task-instance-${item.id}`}><Card style={{ flexDirection: 'row', alignItems: 'center', gap: 13, padding: 20 }}>
      <Icon name="check" color={colors.success} size={20} />
      <View style={{ flex: 1, gap: 6 }}><Text style={{ color: colors.muted, fontSize: 14 }}>{t("已删除的任务")}</Text>
        {!!item.completion_level && <Text style={{ color: colors.muted, fontSize: 11 }}>{item.completion_level}</Text>}</View>
      {item.score_awarded !== 0 && <Text style={{ color: colors.accent, fontSize: 12 }}>+{item.score_awarded}{t("分")}</Text>}
    </Card></View>;
    return <TaskCard key={item.id} item={item} task={task} schedule={data!.schedules.find(s => s.id === item.task_schedule_id)}
      goalTitle={data!.goals.find(g => g.id === task.goal_id)?.title} today={data!.progress.today} locked={locked}
      onComplete={() => complete(task, item)} onMenu={() => setMenu(task)} />;
  };
  if (!focused) return null;
  return <Page title={upcomingView ? '待办' : '首页'}>
    {upcomingView && data && selected && <AgendaHeader value={selected} today={data.progress.today} disabled={locked}
      marked={dateReady ? data.month.filter(i => i.status === 'todo' && data.tasks.some(t => t.id === i.task_id && t.is_active)).map(i => i.date_instance) : []} onSelect={select} />}
    {!upcomingView && selected && data && <>
      <View style={{ gap: 6 }}>
        <Text accessibilityRole="header" style={{ color: colors.text, fontSize: 25, fontWeight: '800' }}>{t("今天")}</Text>
        <Text testID="home-today-date" style={{ color: colors.muted, fontSize: 13 }}>{fullDateLabel(selected)}</Text>
      </View>
      <Card style={{ flexDirection: 'row', justifyContent: 'space-between', padding: 20 }}>
        <View style={{ gap: 9 }}>
          <Text style={{ color: colors.muted, fontSize: 12 }}>{selectedGoal !== null ? t("目标已完成") : selected === data.progress.today ? t("今日已完成") : t("当天任务已完成")}</Text>
          <Text testID="completion-count" style={{ color: colors.text, fontSize: 26, fontWeight: '800' }}>{selectedGoal === null && selected === data.progress.today ? data.progress.completed_today : dateReady ? done.length : '—'}<Text style={{ fontSize: 12, fontWeight: '400', color: colors.muted }}>{t("件")}</Text></Text>
        </View>
        <View style={{ width: 1, backgroundColor: colors.border }} />
        <View style={{ gap: 9, minWidth: 85 }}>
          <Text style={{ color: colors.muted, fontSize: 12 }}>{t("待完成")}</Text>
          <Text style={{ color: colors.accent, fontSize: 26, fontWeight: '800' }}>{loading || !dateReady ? '—' : todo.length}<Text style={{ fontSize: 12, fontWeight: '400', color: colors.muted }}>{t("件")}</Text></Text>
        </View>
      </Card>
    </>}
    {!upcomingView && data && <GuideTarget id="home-boss"><BossCard progress={data.progress} feedback={feedback} compact onPress={() => { if (guide.open && guide.step === 3) void guide.controller.next(); router.navigate('/adventure'); }} /></GuideTarget>}
    {!upcomingView && data && <GuideTarget id="home-goals"><GoalStrip rows={rows} value={selectedGoal} onChange={setSelectedGoal} onCreate={() => { if (guide.open) void guide.controller.close(); setGoalEditor(true); }} disabled={locked} ready={dateReady && !loading} /></GuideTarget>}
    <View testID="task-list-actions" style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
      <Text style={{ flex: 1, fontSize: 18, color: colors.text, fontWeight: '800' }}>{t("任务清单")}</Text>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
        <GuideTarget id="home-add-task" activate={openTask}>
          <Button title={t("添加")} accessibilityLabel={t("添加任务")} compact icon="plus" disabled={locked || !data} onPress={openTask} />
        </GuideTarget>
      </View>
    </View>
    <Message text={error} /><Message text={notice} success />
    {loading ? <View style={{ paddingVertical: 35 }}><ActivityIndicator color={colors.accent} accessibilityLabel={t("加载任务")} /></View>
      : <View style={{ gap: 12 }}>
        {upcomingView ? groups.map(group => <View key={group.date} testID={`agenda-day-${group.date}`} style={{ gap: 12, marginBottom: 16 }}>
          <Text accessibilityRole="header" style={{ color: colors.text, fontSize: 15, fontWeight: '700' }}>{fullDateLabel(group.date)}{group.date === data?.progress.today ? t(" · 今天") : group.date === addDays(data!.progress.today, 1) ? t(" · 明天") : ''}</Text>
          {group.items.map(taskRow)}
        </View>) : todo.map(taskRow)}
        {!filtered.length && data && dateReady && <Card style={{ paddingVertical: 35, alignItems: 'center', gap: 15 }}>
          <Icon name="check-square" size={30} color={colors.muted} />
          {!data.tasks.length && data.progress.total_completed === 0 && selected === data.progress.today ? <>
            <Text style={{ color: colors.text, fontSize: 17, fontWeight: '700' }}>{t("从第一件事开始")}</Text>
            <Button title={t("添加第一个任务")} icon="plus" disabled={locked} onPress={() => { controller.clearMessages(); setEditor({}); }} />
          </> : <Text style={{ color: colors.muted, fontSize: 14 }}>{upcomingView ? t("这段时间没有待办") : selectedGoal === null ? t("今天没有任务") : t("这个目标在当前清单没有任务")}</Text>}
        </Card>}
        {!!done.length && <View style={{ gap: 12, marginTop: todo.length ? 10 : 0 }}>
          <Text style={{ color: colors.muted, fontSize: 12 }}>{t("已完成 ·")}{done.length}</Text>{done.map(taskRow)}
        </View>}
      </View>}
    {!loading && (!data || !dateReady) && <Button title={t("重试")} secondary onPress={() => { void controller.refresh(true); }} />}
    {upcomingView && data?.agenda && dateReady && !loading && <View style={{ gap: 10 }}>
      <Text style={{ color: colors.muted, fontSize: 11, textAlign: 'center' }}>{t("已显示至")}{data.agenda.end}</Text>
      <Button title={t("加载更多")} secondary disabled={locked} onPress={() => { void controller.loadMoreUpcoming(); }} />
    </View>}
    {!upcomingView && !!pausedTasks.length && <View style={{ gap: 10 }}>
      <Pressable accessibilityRole="button" accessibilityLabel={t("已暂停的任务")} onPress={() => setPaused(!paused)} style={{ paddingVertical: 12, flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <Icon name={paused ? 'chevron-down' : 'chevron-right'} size={15} color={colors.muted} />
        <Text style={{ color: colors.muted, fontSize: 12 }}>{t("已暂停 ·")}{pausedTasks.length}</Text>
      </Pressable>
      {paused && pausedTasks.map(task => <Pressable key={task.id} accessibilityRole="button" accessibilityLabel={t("管理 {0}", [task.title])} onPress={() => setMenu(task)}
        style={{ backgroundColor: colors.mutedSurface, borderRadius: 14, padding: 17, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <Text style={{ color: colors.muted, fontSize: 14 }}>{task.title}</Text><Icon name="more-horizontal" color={colors.muted} />
      </Pressable>)}
    </View>}
    {editor && data && <TaskForm {...editor} onClose={() => setEditor(null)} />}
    {goalEditor && data && <ManagementEditor item={{ kind: 'goals' }} onClose={() => setGoalEditor(false)} />}
    {menu && data && <Sheet title={menu.title} translateTitle={false} onClose={() => setMenu(null)} busy={busy}>
      {action(t("编辑任务"), 'edit-3', () => { setEditor({ task: menu }); setMenu(null); })}
      {data.schedules.filter(s => s.task_id === menu.id && s.schedule_type !== 'once').map((schedule, index) => <View key={schedule.id}>
        {action(t("重复设置{0}", [index ? ` ${index + 1}` : '']), 'repeat', () => { setEditor({ task: menu, schedule, scheduleOnly: true }); setMenu(null); })}
      </View>)}
      {action(menu.is_active ? t("暂停任务") : t("恢复任务"), menu.is_active ? 'pause' : 'play', () => { const task = menu; setMenu(null); void controller.toggleTask(task); })}
      {action(t("删除任务"), 'trash-2', () => { setDeleting(menu); setMenu(null); })}
    </Sheet>}
    {deleting && <Sheet title="删除任务" busy={busy} onClose={() => setDeleting(null)}>
      <Text style={{ color: colors.text, lineHeight: 24 }}>{t('删除「{0}」？之后不会继续生成任务；已有积分与行动记录会保留。', [deleting.title])}</Text>
      <Message text={error} /><Button title={t("确认删除")} busy={busy} onPress={() => { void controller.deleteTask(deleting.id).then(ok => { if (ok) setDeleting(null); }); }} />
      <Button title={t("保留任务")} secondary disabled={busy} onPress={() => setDeleting(null)} />
    </Sheet>}
    {scoring && scoringTask && <Sheet title="完成情况" busy={busy} onClose={() => setScoring(null)}>
      <Text style={{ color: colors.text, fontSize: 15 }}>{scoringTask.title}</Text>
      {completionLevels(scoringTask, scoring).map(([level, score]) =>
        <Button key={level} title={t("{0} · +{1} 分", [level, score])} secondary disabled={busy} onPress={() => { void controller.complete(scoring, level).then(ok => { if (ok) setScoring(null); }); }} />)}
      <Message text={error} />
    </Sheet>}
  </Page>;
}
