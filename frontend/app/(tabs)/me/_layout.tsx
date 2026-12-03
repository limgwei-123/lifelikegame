import { Stack } from 'expo-router';
import { useTheme } from '../../../src/theme/ThemeProvider';

export const unstable_settings = { initialRouteName: 'index' };

export default function MyLayout() {
  const { colors } = useTheme();
  return <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.background } }} />;
}
