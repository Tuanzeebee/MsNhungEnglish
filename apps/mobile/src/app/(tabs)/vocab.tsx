import { Ionicons } from '@expo/vector-icons';
import tokens from '@msnhung/tokens';
import { Link } from 'expo-router';
import { useEffect, useState } from 'react';
import { FlatList, Pressable, Text, View } from 'react-native';
import { Empty, Loading } from '@/components/ui';
import { api, type Schemas } from '@/lib/api';

const ICON: Record<string, React.ComponentProps<typeof Ionicons>['name']> = {
  work: 'briefcase-outline',
  travel: 'airplane-outline',
  family: 'home-outline',
};

export default function VocabScreen() {
  const [sets, setSets] = useState<Schemas['VocabSet'][] | null>(null);
  useEffect(() => {
    api.GET('/v1/vocab-sets').then(
      ({ data }) => setSets(data ?? []),
      () => setSets([]),
    );
  }, []);

  if (!sets) return <Loading />;
  if (!sets.length) return <Empty text="Chưa có bộ từ vựng nào." />;
  return (
    <FlatList
      className="flex-1 bg-brand-soft"
      contentContainerClassName="p-4 gap-3"
      data={sets}
      keyExtractor={(s) => s.slug}
      renderItem={({ item: s }) => (
        <Link href={`/vocab/${s.slug}`} asChild>
          <Pressable className="bg-white rounded-xl border border-gray-200 p-4 flex-row items-center gap-4">
            <View className="w-12 h-12 rounded-xl bg-brand-sky items-center justify-center">
              <Ionicons
                name={ICON[s.icon] ?? 'book-outline'}
                size={24}
                color={tokens.colors.brand.DEFAULT}
              />
            </View>
            <View className="flex-1">
              <Text className="font-nunito-bold text-[17px] text-brand-ink">{s.title}</Text>
              <Text className="font-nunito text-[13px] text-body">
                {s.words.length} từ · Flashcard
              </Text>
            </View>
            <Ionicons name="chevron-forward" size={20} color={tokens.colors.brand.DEFAULT} />
          </Pressable>
        </Link>
      )}
    />
  );
}
