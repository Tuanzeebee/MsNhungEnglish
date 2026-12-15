import { Ionicons } from '@expo/vector-icons';
import { Tabs } from 'expo-router';
import type { ColorValue } from 'react-native';
import tokens from '@msnhung/tokens';

const icon =
  (name: React.ComponentProps<typeof Ionicons>['name']) =>
  ({ color, size }: { color: ColorValue; size: number }) => (
    <Ionicons name={name} color={color as string} size={size} />
  );

export default function TabLayout() {
  return (
    <Tabs
      screenOptions={{
        tabBarActiveTintColor: tokens.colors.brand.DEFAULT,
        tabBarLabelStyle: { fontFamily: 'Nunito_600SemiBold' },
        headerTitleStyle: { fontFamily: 'Nunito_700Bold', color: tokens.colors.brand.ink },
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: 'Phòng thi thử',
          tabBarLabel: 'Đề thi',
          tabBarIcon: icon('document-text-outline'),
        }}
      />
      <Tabs.Screen
        name="vocab"
        options={{
          title: 'Học từ vựng',
          tabBarLabel: 'Từ vựng',
          tabBarIcon: icon('albums-outline'),
        }}
      />
      <Tabs.Screen
        name="account"
        options={{ title: 'Tài khoản', tabBarIcon: icon('person-circle-outline') }}
      />
    </Tabs>
  );
}
