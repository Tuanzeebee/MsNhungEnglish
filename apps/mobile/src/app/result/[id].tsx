import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { Button, Empty, Loading } from '@/components/ui';
import { api, type Schemas } from '@/lib/api';
import { formatDuration, LETTERS } from '@/lib/format';

export default function ResultScreen() {
  const id = Number(useLocalSearchParams<{ id: string }>().id);
  const [result, setResult] = useState<Schemas['AttemptResult'] | null | undefined>(undefined);

  useEffect(() => {
    api.GET('/v1/attempts/{id}', { params: { path: { id } } }).then(
      ({ data }) => setResult(data ?? null),
      () => setResult(null),
    );
  }, [id]);

  if (result === undefined) return <Loading />;
  if (!result) return <Empty text="Không tìm thấy kết quả bài làm." />;

  const pct = result.total ? result.correct / result.total : 0;
  let n = 0;
  return (
    <ScrollView className="flex-1 bg-brand-soft" contentContainerClassName="p-4 gap-4">
      <View className="bg-white rounded-2xl p-6 items-center gap-2">
        <Text className="font-nunito text-body">{result.exam_title}</Text>
        <Text className="font-nunito-black text-[48px] text-brand">
          {result.correct}/{result.total}
        </Text>
        <Text className="font-nunito-black text-[22px] text-brand-ink">
          {pct >= 0.8
            ? 'Xuất sắc!'
            : pct >= 0.6
              ? 'Làm tốt lắm!'
              : pct >= 0.4
                ? 'Cố lên nhé!'
                : 'Cần ôn thêm'}
        </Text>
        <Text className="font-nunito text-body">
          Thời gian: {formatDuration(result.duration_seconds)}
        </Text>
        <View className="flex-row gap-3 mt-3">
          <Button
            title="Làm lại"
            variant="outline"
            onPress={() => router.replace(`/exam/${result.exam_id}`)}
          />
          <Button title="Làm đề khác" onPress={() => router.dismissTo('/')} />
        </View>
      </View>

      <Text className="font-nunito-black text-[18px] text-brand-ink">
        Xem lại bài làm & giải thích
      </Text>
      {result.sections.map((s, si) => (
        <View key={si} className="gap-3">
          {!!s.passage && (
            <Text className="font-nunito bg-white rounded-xl p-4 text-[14px] leading-6 text-brand-ink">
              {s.passage}
            </Text>
          )}
          {s.questions.map((q) => {
            n++;
            return (
              <View
                key={q.id}
                className={`bg-white rounded-xl p-4 gap-2 border ${q.is_correct ? 'border-green-200' : 'border-red-200'}`}
              >
                <Text className="font-nunito-bold text-[16px] text-brand-ink">
                  <Text className={q.is_correct ? 'text-green-600' : 'text-danger'}>{n}. </Text>
                  {q.prompt}
                </Text>
                {q.options.map((o, k) => {
                  const cls =
                    o.id === q.correct_option_id
                      ? 'bg-green-50 border-green-400 text-green-800'
                      : o.id === q.chosen_option_id
                        ? 'bg-red-50 border-red-400 text-red-700 line-through'
                        : 'border-gray-200 text-body';
                  return (
                    <Text
                      key={o.id}
                      className={`font-nunito-semibold rounded-lg border px-3 py-2 overflow-hidden ${cls}`}
                    >
                      {LETTERS[k]}. {o.content}
                    </Text>
                  );
                })}
                {q.chosen_option_id === null && (
                  <Text className="font-nunito-semibold text-danger text-[13px]">Bỏ trống</Text>
                )}
                {!!q.explanation && (
                  <Text className="font-nunito bg-brand-soft rounded-lg p-3 text-brand-ink overflow-hidden">
                    <Text className="font-nunito-bold">Giải thích: </Text>
                    {q.explanation}
                  </Text>
                )}
              </View>
            );
          })}
        </View>
      ))}
    </ScrollView>
  );
}
