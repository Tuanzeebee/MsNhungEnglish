import { Ionicons } from '@expo/vector-icons';
import tokens from '@msnhung/tokens';
import { useAudioPlayer, useAudioPlayerStatus } from 'expo-audio';
import { Pressable, Text } from 'react-native';

// Play/pause for a section's listening audio.
export function AudioButton({ url }: { url: string }) {
  const player = useAudioPlayer(url);
  const status = useAudioPlayerStatus(player);
  return (
    <Pressable
      onPress={() => (status.playing ? player.pause() : player.play())}
      className="flex-row items-center gap-2 self-start rounded-full bg-brand-sky px-4 py-2"
    >
      <Ionicons
        name={status.playing ? 'pause' : 'play'}
        size={18}
        color={tokens.colors.brand.DEFAULT}
      />
      <Text className="font-nunito-bold text-brand">
        {status.playing ? 'Tạm dừng' : 'Nghe audio'}
      </Text>
    </Pressable>
  );
}
