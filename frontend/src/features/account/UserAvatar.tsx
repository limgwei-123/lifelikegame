import { Image, View } from 'react-native';
import { useTheme } from '../../theme/ThemeProvider';
import { resolveAvatarKey } from './model';

const portraits = {
  knight: require('../../../assets/avatars/knight.png'),
  mage: require('../../../assets/avatars/mage.png'),
  ranger: require('../../../assets/avatars/ranger.png'),
  cleric: require('../../../assets/avatars/cleric.png'),
};

export function UserAvatar({ avatarKey = 'leaf', size = 64 }: { avatarKey?: string; size?: number }) {
  const { colors } = useTheme();
  const role = resolveAvatarKey(avatarKey) ?? 'knight';
  return <View testID={`avatar-${role}`} style={{ width: size, height: size, borderRadius: size * 0.3,
    backgroundColor: colors.accentSoft, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }}>
    <Image testID={`portrait-${role}`} source={portraits[role]} accessible={false} resizeMode="contain"
      style={{ width: size * 0.94, height: size * 0.94 }} />
  </View>;
}
