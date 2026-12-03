import { t, useLocale } from '../../i18n';
import { useState } from 'react';
import { Text, View } from 'react-native';
import type { Task, TaskSchedule } from '../../api/tasks';
import { Chip } from '../../components/Chip';
import { Sheet } from '../../components/Sheet';
import { Button, Field, Message } from '../../components/ui';
import { GoalSelect } from '../../components/GoalSelect';
import { GuideTarget } from '../onboarding/GuideTarget';
import { useGuide } from '../onboarding/GuideProvider';
import { useTheme } from '../../theme/ThemeProvider';
import { useHome } from '../home/HomeProvider';
import { DateField } from './Calendar';
import { weekday, weekNames } from './dates';
import { buildTaskPayload, selectTaskGoal, type TaskFormValue } from './model';

export function TaskForm({ task, schedule, scheduleOnly = false, onClose, initialGoalId = null }:
  { task?: Task; schedule?: TaskSchedule; scheduleOnly?: boolean; onClose: () => void; initialGoalId?: number | null }) {
  useLocale();
  const { colors } = useTheme();
  const guide = useGuide();
  const { data, selectedDate, busy, error, controller } = useHome();
  const today = data!.progress.today;
  const [form, setForm] = useState<TaskFormValue>({ title: task?.title ?? '', description: task?.description ?? '',
    goalId: task?.goal_id ?? initialGoalId, schemeId: task?.scoring_scheme_id ?? null, kind: schedule?.schedule_type ?? 'once',
    start: schedule?.start_date || selectedDate || today, end: schedule?.end_date || '',
    days: schedule?.schedule_value_json.days ?? [weekday(selectedDate || today)],
    monthDay: schedule?.schedule_value_json.day ?? Number((selectedDate || today).slice(8)) });
  const [validation, setValidation] = useState<string | null>(null);
  const set = <K extends keyof TaskFormValue>(key: K, value: TaskFormValue[K]) => setForm(old => ({ ...old, [key]: value }));
  const creating = !task;
  const locked = busy || guide.open;
  const submit = async () => {
    if (locked) return;
    setValidation(null);
    try {
      if (!form.title.trim() || form.title.trim().length > 255) throw new Error(t("任务名称需要 1–255 个字符。"));
      const result = creating ? await controller.create(buildTaskPayload(form))
        : scheduleOnly && schedule ? await controller.updateSchedule(schedule.id, buildTaskPayload(form).schedule)
          : await controller.editTask(task.id, form.title, form.description);
      if (result) onClose();
    } catch (failure) { setValidation(failure instanceof Error ? failure.message : t("请检查输入。")); }
  };
  const label = (title: string) => <Text style={{ color: colors.text, fontSize: 13, fontWeight: '600' }}>{title}</Text>;
  return <Sheet title={creating ? '添加任务' : scheduleOnly ? '重复设置' : '编辑任务'} guideHost={creating} onClose={() => { if (guide.open && guide.step === 1) void guide.controller.close(); onClose(); }} busy={busy}>
    {!scheduleOnly && <>
      <Field label={t("任务名称")} icon="edit-3" placeholder={t("想完成什么？")} value={form.title} onChangeText={value => set('title', value)} maxLength={255} editable={!locked} />
      <Field label={t("备注（选填）")} icon="align-left" placeholder={t("补充一点细节")} value={form.description} onChangeText={value => set('description', value)} multiline editable={!locked} />
    </>}
    {creating && <>
      <GuideTarget id="task-goal" exit={onClose} style={{ gap: 10 }}>{label(t("目标（选填）"))}
        <GoalSelect goals={data!.goals} value={form.goalId} onChange={goalId => setForm(old => selectTaskGoal(old, goalId))} disabled={busy} />
      </GuideTarget>
      {form.goalId !== null && <View style={{ gap: 10 }}>{label(t("评分方案"))}
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          <Chip label={t("系统默认")} selected={form.schemeId === null} onPress={() => set('schemeId', null)} disabled={locked} />
          {data!.schemes.map(scheme => <Chip key={scheme.id} label={scheme.title} selected={form.schemeId === scheme.id} onPress={() => set('schemeId', scheme.id)} disabled={locked} />)}
        </View>
      </View>}
    </>}
    {(creating || scheduleOnly) && <>
      <View style={{ gap: 10 }}>{label(t("重复"))}
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {(['once', 'daily', 'weekly', 'monthly'] as const).filter(kind => creating || kind !== 'once').map(kind =>
            <Chip key={kind} label={{ once: t("不重复"), daily: t("每天"), weekly: t("每周"), monthly: t("每月") }[kind]}
              selected={form.kind === kind} onPress={() => set('kind', kind)} disabled={locked} />)}
        </View>
      </View>
      {form.kind === 'weekly' && <View style={{ gap: 10 }}>{label(t("重复日"))}
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 7 }}>
          {weekNames.map((name, index) => <Chip key={name} label={t("周{0}", [t(name)])} selected={form.days.includes(index)} disabled={locked}
            onPress={() => set('days', form.days.includes(index) ? form.days.filter(d => d !== index) : [...form.days, index])} />)}
        </View>
      </View>}
      {form.kind === 'monthly' && <>
        <Field label={t("每月几号")} icon="calendar" value={String(form.monthDay || '')} onChangeText={value => set('monthDay', Number(value))} keyboardType="number-pad" maxLength={2} editable={!locked} />
        {form.monthDay > 28 && <Text style={{ color: colors.muted, fontSize: 12, lineHeight: 19 }}>{t("没有这一天的月份会跳过。")}</Text>}
      </>}
      <DateField label={form.kind === 'once' ? t("任务日期") : t("开始日期")} value={form.start} base={today} today={today} onChange={date => set('start', date)} disabled={locked} />
      {form.kind !== 'once' && <DateField label={t("结束日期（选填）")} value={form.end} base={form.start} today={today} onChange={date => set('end', date)} optional disabled={locked} />}
      {scheduleOnly && <Text style={{ color: colors.muted, fontSize: 12, lineHeight: 20 }}>{t("已生成的当前任务保留原日期；重复规则用于后续安排。")}</Text>}
    </>}
    <Message text={validation || error} />
    <Button title={creating ? t("添加任务") : t("保存修改")} onPress={() => { void submit(); }} busy={busy} disabled={guide.open} icon={creating ? 'plus' : 'check'} />
  </Sheet>;
}
