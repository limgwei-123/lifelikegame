import { t, useLocale } from '../../i18n';
import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import type { EditableItem } from '../../api/management';
import { Sheet } from '../../components/Sheet';
import { Button, Field, Icon, Message } from '../../components/ui';
import { useTheme } from '../../theme/ThemeProvider';
import { useHome } from '../home/HomeProvider';
import { DateField } from '../tasks/Calendar';
import { sortedScoringLevels } from '../tasks/scoring';
import { goalPayload, rewardPayload, schemePayload, type GoalForm, type LevelForm } from './model';

const labels = { goals: '目标', scoring: '评分方案', rewards: '奖励' };

export function ManagementEditor({ item, onClose, onSaved }: { item: EditableItem; onClose: () => void; onSaved?: () => void }) {
  useLocale();
  const { colors } = useTheme();
  const { data, busy, loading, error, controller } = useHome();
  const [title, setTitle] = useState(item.value?.title || '');
  const goal = item.kind === 'goals' ? item.value : undefined;
  const reward = item.kind === 'rewards' ? item.value : undefined;
  const scheme = item.kind === 'scoring' ? item.value : undefined;
  const [dates, setDates] = useState<Omit<GoalForm, 'title'>>({ start: goal?.start_date || data!.progress.today,
    target: goal?.target_date || '', current: goal?.current_value || '', goal: goal?.target_value || '' });
  const [description, setDescription] = useState(reward?.description || '');
  const [cost, setCost] = useState(String(reward?.cost_points ?? ''));
  const [levels, setLevels] = useState<LevelForm[]>(scheme ? sortedScoringLevels(scheme.levels_json).map(([name, points]) => ({ name, points: String(points) })) : [{ name: t("完成"), points: '1' }]);
  const [validation, setValidation] = useState<string | null>(null);
  const locked = busy || loading;
  const submit = async () => {
    if (locked) return;
    setValidation(null);
    try {
      const ok = item.kind === 'goals' ? await controller.saveGoal(goalPayload({ ...dates, title }), item.value?.id)
        : item.kind === 'scoring' ? await controller.saveScheme(schemePayload(title, levels), item.value?.id)
          : await controller.saveReward(rewardPayload(title, description, cost), item.value?.id);
      if (ok) { onClose(); onSaved?.(); }
    } catch (failure) { setValidation(failure instanceof Error ? failure.message : t("请检查输入。")); }
  };
  return <Sheet title={`${item.value ? '编辑' : '添加'}${labels[item.kind]}`} busy={busy} onClose={onClose}>
    <Field label={t(labels[item.kind] + '名称')} icon={item.kind === 'goals' ? 'flag' : item.kind === 'rewards' ? 'gift' : 'layers'}
      value={title} onChangeText={setTitle} placeholder={t('给' + labels[item.kind] + '取个名字')} editable={!locked} maxLength={510} />
    {item.kind === 'goals' && <>
      <DateField label={t("开始日期")} value={dates.start} base={data!.progress.today} today={data!.progress.today} disabled={locked}
        onChange={start => setDates(old => ({ ...old, start }))} />
      <DateField label={t("目标日期（选填）")} value={dates.target} base={dates.start} today={data!.progress.today} disabled={locked} optional
        onChange={target => setDates(old => ({ ...old, target }))} />
      <Field label={t("当前进度（选填）")} icon="activity" value={dates.current} placeholder={t("例如：每周 1 次")} editable={!locked}
        onChangeText={current => setDates(old => ({ ...old, current }))} maxLength={510} />
      <Field label={t("期望进度（选填）")} icon="target" value={dates.goal} placeholder={t("例如：每周 3 次")} editable={!locked}
        onChangeText={goal => setDates(old => ({ ...old, goal }))} maxLength={510} />
    </>}
    {item.kind === 'scoring' && <>
      <Text style={{ color: colors.text, fontWeight: '700', fontSize: 14 }}>{t("评分等级")}</Text>
      {levels.map((level, index) => <View key={index} style={{ padding: 15, gap: 12, borderRadius: 16, backgroundColor: colors.mutedSurface }}>
        <Field label={t("等级 {0} 名称", [index + 1])} icon="tag" value={level.name} editable={!locked} maxLength={200}
          onChangeText={name => setLevels(old => old.map((row, i) => i === index ? { ...row, name } : row))} />
        <Field label={t("等级 {0} 分数", [index + 1])} icon="award" value={level.points} editable={!locked} keyboardType="numbers-and-punctuation"
          onChangeText={points => setLevels(old => old.map((row, i) => i === index ? { ...row, points } : row))} />
        <Pressable accessibilityRole="button" accessibilityLabel={t("移除等级 {0}", [index + 1])} disabled={locked || levels.length === 1}
          onPress={() => setLevels(old => old.filter((_, i) => i !== index))} style={{ alignSelf: 'flex-end', padding: 8, flexDirection: 'row', gap: 6, opacity: levels.length === 1 ? 0.3 : 1 }}>
          <Icon name="trash-2" color={colors.danger} size={13} /><Text style={{ color: colors.danger, fontSize: 12 }}>{t("移除")}</Text>
        </Pressable>
      </View>)}
      <Button title={t("添加等级")} secondary icon="plus" disabled={locked} onPress={() => setLevels(old => [...old, { name: '', points: '' }])} />
      {!!item.value && <Text style={{ color: colors.muted, fontSize: 12, lineHeight: 20 }}>{t("已有任务及已生成记录保留原评分。")}</Text>}
    </>}
    {item.kind === 'rewards' && <>
      <Field label={t("所需积分")} icon="award" value={cost} editable={!locked} keyboardType="number-pad" placeholder={t("0 或正整数")} onChangeText={setCost} />
      <Field label={t("奖励说明（选填）")} icon="align-left" value={description} editable={!locked} multiline placeholder={t("奖励自己什么？")} onChangeText={setDescription} />
      {reward?.status === 'redeemed' && <Text style={{ color: colors.muted, fontSize: 12 }}>{t("历史兑换记录保持原样。")}</Text>}
    </>}
    <Message text={validation || error} />
    <Button title={t('保存' + labels[item.kind])} icon="check" busy={busy} disabled={loading} onPress={() => { void submit(); }} />
  </Sheet>;
}
