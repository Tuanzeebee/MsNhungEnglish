import '../global.css';
import {
  Nunito_400Regular,
  Nunito_600SemiBold,
  Nunito_700Bold,
  Nunito_900Black,
  useFonts,
} from '@expo-google-fonts/nunito';
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { AuthProvider } from '@/lib/auth';
import tokens from '@msnhung/tokens';

SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
  const [loaded] = useFonts({
    Nunito_400Regular,
    Nunito_600SemiBold,
    Nunito_700Bold,
    Nunito_900Black,
  });
  useEffect(() => {
    if (loaded) SplashScreen.hideAsync();
  }, [loaded]);
  if (!loaded) return null;

  return (
    <AuthProvider>
      <StatusBar style="dark" />
      <Stack
        screenOptions={{
          headerTintColor: tokens.colors.brand.DEFAULT,
          headerTitleStyle: { fontFamily: 'Nunito_700Bold', color: tokens.colors.brand.ink },
          headerBackTitle: 'Quay lại',
        }}
      >
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen name="login" options={{ presentation: 'modal', title: 'Đăng nhập' }} />
        <Stack.Screen name="exam/[id]" options={{ title: 'Làm bài' }} />
        <Stack.Screen name="result/[id]" options={{ title: 'Kết quả' }} />
        <Stack.Screen name="vocab/[slug]" options={{ title: 'Flashcard' }} />
      </Stack>
    </AuthProvider>
  );
}
