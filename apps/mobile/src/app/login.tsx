import { router } from 'expo-router';
import { useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  Text,
  TextInput,
} from 'react-native';
import { Button } from '@/components/ui';
import { useAuth } from '@/lib/auth';

const input =
  'h-12 rounded-lg border border-gray-300 bg-white px-3 font-nunito text-[15px] text-brand-ink';

export default function LoginScreen() {
  const { login, register } = useAuth();
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const isLogin = mode === 'login';

  async function submit() {
    setBusy(true);
    setError('');
    const err = isLogin
      ? await login(email.trim(), password)
      : await register(name.trim(), email.trim(), password);
    setBusy(false);
    if (err) return setError(err);
    router.back();
  }

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      className="flex-1 bg-brand-soft"
    >
      <ScrollView contentContainerClassName="p-6 gap-3" keyboardShouldPersistTaps="handled">
        <Text className="font-nunito-black text-[26px] text-brand-ink text-center">
          {isLogin ? 'Đăng nhập' : 'Tạo tài khoản'}
        </Text>
        <Text className="font-nunito text-body text-center mb-2">
          Miễn phí: làm đề, lưu kết quả và từ đã thuộc.
        </Text>
        {!isLogin && (
          <TextInput
            className={input}
            placeholder="Họ và tên"
            value={name}
            onChangeText={setName}
            autoComplete="name"
          />
        )}
        <TextInput
          className={input}
          placeholder="Email"
          value={email}
          onChangeText={setEmail}
          autoCapitalize="none"
          keyboardType="email-address"
          autoComplete="email"
        />
        <TextInput
          className={input}
          placeholder="Mật khẩu"
          value={password}
          onChangeText={setPassword}
          secureTextEntry
          autoComplete={isLogin ? 'current-password' : 'new-password'}
        />
        {!isLogin && (
          <Text className="font-nunito text-[12px] text-body">
            Khi đăng ký, bạn đồng ý với Điều khoản sử dụng và Chính sách bảo mật của Ms.Nhung
            English (xem trên website).
          </Text>
        )}
        {!!error && <Text className="font-nunito-semibold text-danger">{error}</Text>}
        <Button
          title={busy ? 'Đang xử lý...' : isLogin ? 'Đăng nhập' : 'Đăng ký'}
          onPress={submit}
          disabled={busy}
        />
        <Pressable onPress={() => setMode(isLogin ? 'register' : 'login')} className="py-3">
          <Text className="font-nunito-bold text-brand text-center">
            {isLogin ? 'Chưa có tài khoản? Đăng ký' : 'Đã có tài khoản? Đăng nhập'}
          </Text>
        </Pressable>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
