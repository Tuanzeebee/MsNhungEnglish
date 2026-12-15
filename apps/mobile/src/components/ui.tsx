import tokens from '@msnhung/tokens';
import { ActivityIndicator, Pressable, Text, View } from 'react-native';

export function Button({
  title,
  onPress,
  variant = 'primary',
  disabled,
}: {
  title: string;
  onPress: () => void;
  variant?: 'primary' | 'outline';
  disabled?: boolean;
}) {
  const primary = variant === 'primary';
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      className={`h-12 px-5 rounded-lg items-center justify-center ${primary ? 'bg-brand' : 'border border-brand bg-white'} ${disabled ? 'opacity-50' : ''}`}
    >
      <Text className={`font-nunito-bold text-[15px] ${primary ? 'text-white' : 'text-brand'}`}>
        {title}
      </Text>
    </Pressable>
  );
}

export function Loading() {
  return (
    <View className="flex-1 items-center justify-center bg-brand-soft">
      <ActivityIndicator color={tokens.colors.brand.DEFAULT} />
    </View>
  );
}

export function Empty({ text, children }: { text: string; children?: React.ReactNode }) {
  return (
    <View className="flex-1 items-center justify-center bg-brand-soft p-8 gap-4">
      <Text className="font-nunito-semibold text-body text-center text-[15px]">{text}</Text>
      {children}
    </View>
  );
}

export function Tag({ text, tone = 'sky' }: { text: string; tone?: 'sky' | 'gray' | 'cream' }) {
  const cls = {
    sky: 'bg-brand-sky text-brand',
    gray: 'bg-gray-100 text-body',
    cream: 'bg-tint-cream text-tint-cream-ink',
  }[tone];
  return (
    <Text className={`font-nunito-semibold text-[11px] rounded px-2 py-1 overflow-hidden ${cls}`}>
      {text}
    </Text>
  );
}
