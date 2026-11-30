import { Stack } from 'expo-router';
import { View } from 'react-native';
import { useFonts } from 'expo-font';
import ServerWakeBanner from '@/components/ServerWakeBanner';
import { Colors, Fonts } from '@/constants/colors';

export default function AuthLayout() {
  // Letra del estilo Limón. Si tarda o falla, la app sigue con la letra del sistema.
  const [fontsLoaded, fontError] = useFonts({
    [Fonts.regular]: require('../assets/fonts/PlusJakartaSans_400Regular.ttf'),
    [Fonts.semibold]: require('../assets/fonts/PlusJakartaSans_600SemiBold.ttf'),
    [Fonts.bold]: require('../assets/fonts/PlusJakartaSans_700Bold.ttf'),
    [Fonts.extrabold]: require('../assets/fonts/PlusJakartaSans_800ExtraBold.ttf'),
  });

  if (!fontsLoaded && !fontError) return <View style={{ flex: 1, backgroundColor: Colors.background }} />;

  return (
    <View style={{ flex: 1, backgroundColor: Colors.background }}>
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: Colors.background } }} />
      <ServerWakeBanner />
    </View>
  );
}
