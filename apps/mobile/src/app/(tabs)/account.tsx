import { Link, router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { FlatList, Pressable, Text, View } from 'react-native';
import { Button, Empty, Loading } from '@/components/ui';
import { api, type Schemas } from '@/lib/api';
import { useAuth } from '@/lib/auth';

export default function AccountScreen() {
  const { user, loading, logout } = useAuth();
  const [history, setHistory] = useState<Schemas['AttemptSummary'][]>([]);

  useFocusEffect(
    useCallback(() => {
      if (user) api.GET('/v1/me/attempts').then(({ data }) => setHistory(data ?? []));
    }, [user]),
  );

  if (loading) return <Loading />;
  if (!user)
    return (
      <Empty text="Đăng nhập để lưu kết quả làm bài và từ vựng đã thuộc.">
        <Button title="Đăng nhập / Đăng ký" onPress={() => router.push('/login')} />
      </Empty>
    );

  return (
    <FlatList
      className="flex-1 bg-brand-soft"
      contentContainerClassName="p-4 gap-3"
      data={history}
      keyExtractor={(a) => String(a.id)}
      ListHeaderComponent={
        <View className="bg-white rounded-2xl p-5 gap-1 mb-2">
          <Text className="font-nunito-black text-[20px] text-brand-ink">{user.name}</Text>
          <Text className="font-nunito text-body">{user.email}</Text>
          <View className="mt-3 self-start">
            <Button title="Đăng xuất" variant="outline" onPress={logout} />
          </View>
          <Text className="font-nunito-black text-[17px] text-brand-ink mt-4">Lịch sử làm bài</Text>
        </View>
      }
      ListEmptyComponent={
        <Text className="font-nunito text-body text-center">Bạn chưa làm đề nào.</Text>
      }
      renderItem={({ item: a }) => (
        <Link href={`/result/${a.id}`} asChild>
          <Pressable className="bg-white rounded-xl p-4 flex-row items-center gap-3">
            <View className="flex-1">
              <Text className="font-nunito-bold text-brand-ink">{a.exam_title}</Text>
              <Text className="font-nunito text-[12px] text-body">
                {new Date(a.submitted_at).toLocaleString('vi-VN')}
              </Text>
            </View>
            <Text className="font-nunito-black text-[18px] text-brand">
              {a.correct}/{a.total}
            </Text>
          </Pressable>
        </Link>
      )}
    />
  );
}
