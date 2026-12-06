import { Stack, usePathname } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { SessionGate } from '../src/components/SessionGate';
import { SessionProvider, useSession } from '../src/session/SessionProvider';
import { ThemeProvider, useTheme } from '../src/theme/ThemeProvider';
import { LanguageProvider, SessionLanguage } from '../src/i18n/LanguageProvider';

function Routes() {
  const { status } = useSession();
  const pathname = usePathname();
  const publicRecovery = pathname === '/forgot-password';
  const { colors, isDark } = useTheme();
  if (!publicRecovery && (status === 'restoring' || status === 'unavailable')) return <SessionGate />;
  return <>
    <StatusBar style={isDark ? 'light' : 'dark'} />
    <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.background } }}>
      <Stack.Protected guard={status === 'signedIn'}><Stack.Screen name="(tabs)" /></Stack.Protected>
      <Stack.Protected guard={status === 'signedOut'}><Stack.Screen name="(auth)" /></Stack.Protected>
      <Stack.Screen name="forgot-password" />
      <Stack.Screen name="+not-found" />
    </Stack>
  </>;
}
export default function RootLayout() {
  return <SafeAreaProvider><LanguageProvider><ThemeProvider><SessionProvider><SessionLanguage /><Routes /></SessionProvider></ThemeProvider></LanguageProvider></SafeAreaProvider>;
}
