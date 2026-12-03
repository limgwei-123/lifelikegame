import { useState } from 'react';
import { Text, View } from 'react-native';
import { Sheet } from '../../components/Sheet';
import { Chip } from '../../components/Chip';
import { Button, Message } from '../../components/ui';
import { t, useLocale } from '../../i18n';
import type { LanguagePreference } from '../../i18n/model';
import { useHome } from '../home/HomeProvider';
import { useTheme } from '../../theme/ThemeProvider';

export function LanguageSheet({ onClose }: { onClose: () => void }) {
  const { preference } = useLocale();
  const [selection, setSelection] = useState<LanguagePreference>(preference);
  const { controller, busy, loading, error } = useHome();
  const { colors } = useTheme();
  const options: { value: LanguagePreference; label: string }[] = [
    { value: 'system', label: t('跟随系统') }, { value: 'zh-CN', label: '简体中文' }, { value: 'en', label: 'English' },
  ];
  return <Sheet title="语言" busy={busy} onClose={onClose}>
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
      {options.map(option => <Chip key={option.value} label={option.label} selected={selection === option.value}
        disabled={busy || loading} onPress={() => setSelection(option.value)} />)}
    </View>
    <Text style={{ color: colors.muted, fontSize: 13, lineHeight: 21 }}>{t('设备语言不受支持时使用英文。')}</Text>
    <Message text={error} />
    <Button title={t('保存')} icon="check" busy={busy} disabled={loading} onPress={() => {
      void controller.saveLanguage(selection).then(ok => { if (ok) onClose(); });
    }} />
  </Sheet>;
}
