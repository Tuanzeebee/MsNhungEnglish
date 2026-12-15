import tokens from '@msnhung/tokens';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Pressable, ScrollView, Text, View } from 'react-native';
import { AudioButton } from '@/components/AudioButton';
import { Button, Empty, Loading, Tag } from '@/components/ui';
import { api, errorMessage, type Schemas } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { formatClock, LETTERS } from '@/lib/format';

export default function ExamScreen() {
  const id = Number(useLocalSearchParams<{ id: string }>().id);
  const { user } = useAuth();
  const [exam, setExam] = useState<Schemas['PublicExam'] | null | undefined>(undefined);
  const [attempt, setAttempt] = useState<{ id: number; deadline: number } | null>(null);
  const [now, setNow] = useState(Date.now());
  const [cur, setCur] = useState(0);
  const [answers, setAnswers] = useState<Record<number, number>>({});
  const [busy, setBusy] = useState(false);
  const submitted = useRef(false);
  const nextAutoSubmit = useRef(0); // backoff for auto-submit retries after the deadline

  useEffect(() => {
    api.GET('/v1/exams/{id}', { params: { path: { id } } }).then(
      ({ data }) => setExam(data ?? null),
      () => setExam(null),
    );
  }, [id]);

  const questions = useMemo(
    () => exam?.sections.flatMap((s) => s.questions.map((q) => ({ ...q, section: s }))) ?? [],
    [exam],
  );

  const submit = useCallback(async () => {
    if (!attempt || submitted.current) return;
    submitted.current = true;
    setBusy(true);
    const body = {
      answers: Object.entries(answers).map(([q, o]) => ({ question_id: Number(q), option_id: o })),
    };
    let error;
    try {
      ({ error } = await api.POST('/v1/attempts/{id}/submit', {
        params: { path: { id: attempt.id } },
        body,
      }));
    } catch {
      submitted.current = false;
      nextAutoSubmit.current = Date.now() + 10_000;
      setBusy(false);
      return Alert.alert(
        'Mất kết nối',
        'Kiểm tra mạng rồi bấm Nộp bài lại, bài làm vẫn còn nguyên.',
      );
    }
    setBusy(false);
    const code = error?.error.code;
    if (code === 'time_expired' || code === 'exam_changed') {
      // Final: retrying can't succeed, so stop the timer and leave the screen.
      setAttempt(null);
      Alert.alert('Không nộp được bài', errorMessage(error));
      return router.back();
    }
    if (error && code !== 'conflict') {
      submitted.current = false;
      nextAutoSubmit.current = Date.now() + 10_000;
      return Alert.alert('Không nộp được bài', errorMessage(error));
    }
    router.replace(`/result/${attempt.id}`);
  }, [answers, attempt]);

  const submitRef = useRef(submit);
  useEffect(() => {
    submitRef.current = submit;
  }, [submit]);
  useEffect(() => {
    if (!attempt) return;
    const t = setInterval(() => {
      setNow(Date.now());
      if (Date.now() >= attempt.deadline && Date.now() >= nextAutoSubmit.current)
        submitRef.current();
    }, 1000);
    return () => clearInterval(t);
  }, [attempt]);

  async function start() {
    if (!user) return router.push('/login');
    setBusy(true);
    const { data, error } = await api.POST('/v1/exams/{id}/attempts', { params: { path: { id } } });
    setBusy(false);
    if (!data) return Alert.alert('Không bắt đầu được', errorMessage(error));
    // Keep the server's duration on the local clock (ignores clock skew).
    setAttempt({
      id: data.id,
      deadline: Date.now() + Date.parse(data.deadline_at) - Date.parse(data.started_at),
    });
    setNow(Date.now());
  }

  function confirmSubmit() {
    const blank = questions.length - Object.keys(answers).length;
    Alert.alert(
      'Nộp bài ngay?',
      blank
        ? `Bạn còn ${blank} câu chưa làm. Câu bỏ trống sẽ tính là sai.`
        : 'Bạn đã làm hết các câu.',
      [
        { text: 'Làm tiếp', style: 'cancel' },
        { text: 'Nộp bài', onPress: submit },
      ],
    );
  }

  if (exam === undefined) return <Loading />;
  if (!exam) return <Empty text="Không tìm thấy đề thi." />;

  if (!attempt)
    return (
      <ScrollView className="flex-1 bg-brand-soft" contentContainerClassName="p-4">
        <Stack.Screen options={{ title: exam.skill }} />
        <View className="bg-white rounded-2xl p-6 gap-4">
          <View className="flex-row gap-2">
            <Tag text={exam.skill} />
            {exam.is_sample && <Tag text="Đề mẫu" tone="cream" />}
          </View>
          <Text className="font-nunito-black text-[24px] text-brand-ink">{exam.title}</Text>
          <View className="flex-row gap-3">
            {[
              [questions.length, 'câu hỏi'],
              [exam.minutes, 'phút'],
              [exam.level, 'trình độ'],
            ].map(([v, l]) => (
              <View key={String(l)} className="flex-1 rounded-xl bg-brand-soft p-3 items-center">
                <Text className="font-nunito-black text-[20px] text-brand">{v}</Text>
                <Text className="font-nunito text-[12px] text-brand-ink">{l}</Text>
              </View>
            ))}
          </View>
          <Text className="font-nunito text-[14px] text-body leading-6">
            • Đồng hồ chạy khi bấm Bắt đầu, hết giờ bài tự nộp.{'\n'}• Nộp xong có điểm ngay và giải
            thích từng câu.
          </Text>
          <Button
            title={user ? 'Bắt đầu làm bài' : 'Đăng nhập để làm bài'}
            onPress={start}
            disabled={busy}
          />
        </View>
      </ScrollView>
    );

  const q = questions[cur];
  const left = Math.ceil((attempt.deadline - now) / 1000);
  return (
    <View className="flex-1 bg-brand-soft">
      <Stack.Screen
        options={{
          title: formatClock(left),
          headerTitleStyle: {
            fontFamily: 'Nunito_900Black',
            color: left <= 60 ? tokens.colors.danger : undefined,
          },
          headerBackVisible: false,
          gestureEnabled: false,
          headerRight: () => (
            <Pressable
              onPress={confirmSubmit}
              disabled={busy}
              className="bg-brand rounded-md px-3 py-1.5"
            >
              <Text className="text-white font-nunito-bold">Nộp bài</Text>
            </Pressable>
          ),
        }}
      />
      <ScrollView contentContainerClassName="p-4 gap-4">
        {!!q.section.audio_url && <AudioButton key={q.section.id} url={q.section.audio_url} />}
        {!!q.section.passage && (
          <View className="bg-white rounded-2xl p-4">
            <Text className="font-nunito-bold text-[12px] text-brand uppercase mb-2">
              Đọc đoạn văn sau
            </Text>
            <Text className="font-nunito text-[15px] leading-6 text-brand-ink">
              {q.section.passage}
            </Text>
          </View>
        )}
        <View className="bg-white rounded-2xl p-4 gap-3">
          <Text className="font-nunito-bold text-[14px] text-brand">
            Câu {cur + 1}/{questions.length}
          </Text>
          <Text className="font-nunito-bold text-[18px] text-brand-ink">{q.prompt}</Text>
          {q.options.map((o, k) => {
            const on = answers[q.id] === o.id;
            return (
              <Pressable
                key={o.id}
                accessibilityRole="radio"
                accessibilityState={{ checked: on }}
                onPress={() => setAnswers((a) => ({ ...a, [q.id]: o.id }))}
                className={`flex-row items-center gap-3 rounded-xl border-2 px-3 py-3 ${on ? 'border-brand bg-brand-soft' : 'border-gray-200'}`}
              >
                <View
                  className={`w-8 h-8 rounded-full items-center justify-center ${on ? 'bg-brand' : 'bg-gray-100'}`}
                >
                  <Text className={`font-nunito-black ${on ? 'text-white' : 'text-brand-ink'}`}>
                    {LETTERS[k]}
                  </Text>
                </View>
                <Text className="flex-1 font-nunito-semibold text-[16px] text-brand-ink">
                  {o.content}
                </Text>
              </Pressable>
            );
          })}
        </View>
        <View className="flex-row flex-wrap gap-2">
          {questions.map((x, i) => (
            <Pressable
              key={x.id}
              onPress={() => setCur(i)}
              className={`w-10 h-10 rounded-md border items-center justify-center ${answers[x.id] ? 'bg-brand border-brand' : 'border-gray-300 bg-white'} ${i === cur ? 'border-2 border-brand-ink' : ''}`}
            >
              <Text
                className={`font-nunito-bold ${answers[x.id] ? 'text-white' : 'text-brand-ink'}`}
              >
                {i + 1}
              </Text>
            </Pressable>
          ))}
        </View>
      </ScrollView>
      <View className="flex-row gap-3 p-4 bg-white border-t border-gray-200">
        <View className="flex-1">
          <Button
            title="‹ Câu trước"
            variant="outline"
            onPress={() => setCur(cur - 1)}
            disabled={cur === 0}
          />
        </View>
        <View className="flex-1">
          <Button
            title={cur === questions.length - 1 ? 'Nộp bài' : 'Câu tiếp ›'}
            onPress={() => (cur < questions.length - 1 ? setCur(cur + 1) : confirmSubmit())}
            disabled={busy}
          />
        </View>
      </View>
    </View>
  );
}
