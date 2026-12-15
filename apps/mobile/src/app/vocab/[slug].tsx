import { Stack, useLocalSearchParams } from 'expo-router';
import * as Speech from 'expo-speech';
import { useEffect, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { Button, Empty, Loading } from '@/components/ui';
import { api, type Schemas } from '@/lib/api';
import { useAuth } from '@/lib/auth';

export default function FlashcardScreen() {
  const { slug } = useLocalSearchParams<{ slug: string }>();
  const { user } = useAuth();
  const [set, setSet] = useState<Schemas['VocabSet'] | null | undefined>(undefined);
  const [known, setKnown] = useState<Set<number>>(new Set());
  const [i, setI] = useState(0);
  const [flipped, setFlipped] = useState(false);

  useEffect(() => {
    api.GET('/v1/vocab-sets').then(
      ({ data }) => setSet(data?.find((s) => s.slug === slug) ?? null),
      () => setSet(null),
    );
  }, [slug]);
  useEffect(() => {
    if (user)
      api.GET('/v1/me/known-words').then(({ data }) => data && setKnown(new Set(data.word_ids)));
  }, [user]);

  if (set === undefined) return <Loading />;
  if (!set?.words.length) return <Empty text="Không tìm thấy bộ từ vựng." />;

  const w = set.words[i];
  const isKnown = known.has(w.id);
  const go = (d: number) => {
    setFlipped(false);
    setI((x) => (x + d + set.words.length) % set.words.length);
  };
  // Signed-in users keep known words on the server (PUT replaces the whole list).
  const toggleKnown = () => {
    const next = new Set(known);
    if (isKnown) next.delete(w.id);
    else next.add(w.id);
    setKnown(next);
    if (user) api.PUT('/v1/me/known-words', { body: { word_ids: [...next] } });
  };

  return (
    <View className="flex-1 bg-brand-soft p-4 gap-4">
      <Stack.Screen options={{ title: set.title }} />
      <Text className="font-nunito-bold text-brand-ink text-center">
        {i + 1} / {set.words.length} · Đã thuộc {set.words.filter((x) => known.has(x.id)).length}
      </Text>
      <Pressable
        onPress={() => setFlipped((f) => !f)}
        accessibilityHint="Chạm để lật thẻ"
        className={`flex-1 rounded-2xl items-center justify-center p-6 ${flipped ? 'bg-white border-2 border-brand' : 'bg-brand'}`}
      >
        {flipped ? (
          <>
            <Text className="font-nunito-bold text-brand uppercase text-[13px]">
              {w.part_of_speech}
            </Text>
            <Text className="font-nunito-black text-[30px] text-brand-ink text-center mt-1">
              {w.meaning}
            </Text>
            {!!w.example && (
              <Text className="font-nunito italic text-body text-[16px] text-center mt-4">
                “{w.example}”
              </Text>
            )}
          </>
        ) : (
          <>
            <Text className="font-nunito-black text-[42px] text-white text-center">{w.word}</Text>
            <Text className="font-nunito text-white/80 text-[18px] mt-1">{w.ipa}</Text>
            <Text className="font-nunito text-white/60 text-[13px] mt-6">Chạm để xem nghĩa ↻</Text>
          </>
        )}
      </Pressable>
      <View className="flex-row gap-3">
        <View className="flex-1">
          <Button title="‹ Trước" variant="outline" onPress={() => go(-1)} />
        </View>
        <View className="flex-1">
          <Button
            title="🔊 Nghe"
            variant="outline"
            onPress={() => Speech.speak(w.word, { language: 'en-US', rate: 0.9 })}
          />
        </View>
        <View className="flex-1">
          <Button title="Sau ›" onPress={() => go(1)} />
        </View>
      </View>
      <Button
        title={isKnown ? 'Đã thuộc ✓' : 'Đánh dấu đã thuộc'}
        variant={isKnown ? 'primary' : 'outline'}
        onPress={toggleKnown}
      />
      {!user && (
        <Text className="font-nunito text-[12px] text-body text-center">
          Đăng nhập để lưu từ đã thuộc vào tài khoản.
        </Text>
      )}
    </View>
  );
}
