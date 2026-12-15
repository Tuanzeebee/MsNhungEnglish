import { Link } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { FlatList, Pressable, RefreshControl, Text, View } from 'react-native';
import { Empty, Loading, Tag } from '@/components/ui';
import { api, type Schemas } from '@/lib/api';

const BAND: Record<string, string> = {
  Grammar: 'bg-skill-Grammar',
  Reading: 'bg-skill-Reading',
  Listening: 'bg-skill-Listening',
  Vocabulary: 'bg-skill-Vocabulary',
  Writing: 'bg-skill-Writing',
};

export default function ExamsScreen() {
  const [exams, setExams] = useState<Schemas['ExamSummary'][] | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    const { data } = await api.GET('/v1/exams').catch(() => ({ data: undefined }));
    // TOEIC UI is in the backlog (docs/progress.md): hide TOEIC exams in the app until then.
    setExams((data ?? []).filter((e) => e.skill !== 'TOEIC'));
  }, []);
  useEffect(() => {
    load();
  }, [load]);

  if (!exams) return <Loading />;
  return (
    <FlatList
      className="flex-1 bg-brand-soft"
      contentContainerClassName="p-4 gap-4"
      data={exams}
      keyExtractor={(e) => String(e.id)}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={async () => {
            setRefreshing(true);
            await load();
            setRefreshing(false);
          }}
        />
      }
      ListEmptyComponent={
        <Empty text="Chưa có đề thi nào, hoặc không kết nối được máy chủ. Kéo xuống để thử lại." />
      }
      renderItem={({ item: e }) => (
        <Link href={`/exam/${e.id}`} asChild>
          <Pressable className="bg-white rounded-xl overflow-hidden border border-gray-200">
            <View className={`${BAND[e.skill] ?? 'bg-brand'} py-1`}>
              <Text className="text-white text-center font-nunito-black tracking-wider text-[13px]">
                ĐỀ THI THỬ · {e.skill}
              </Text>
            </View>
            <View className="p-4 gap-2">
              <Text className="font-nunito-bold text-[17px] text-brand-ink">{e.title}</Text>
              <Text className="font-nunito text-[13px] text-body">
                {e.minutes} phút · {e.question_count} câu hỏi
                {e.attempt_count ? ` · ${e.attempt_count} lượt làm` : ''}
              </Text>
              <View className="flex-row gap-2">
                <Tag text={e.skill} />
                <Tag text={e.level} tone="gray" />
                {e.is_sample && <Tag text="Đề mẫu" tone="cream" />}
              </View>
              <Text className="font-nunito-bold text-brand text-[15px] mt-1">Vào thi ngay ›</Text>
            </View>
          </Pressable>
        </Link>
      )}
    />
  );
}
