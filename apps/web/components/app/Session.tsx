'use client';

import { usePathname } from 'next/navigation';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { browserApi, type Schemas, type User } from '@/lib/api';
import { applyLook, DEFAULT_LOOK, rememberLook, type Look } from '@/lib/look';

export type Progress = Schemas['Progress'];

type Session = {
  /** undefined = still loading, null = guest */
  me: User | null | undefined;
  progress: Progress | null;
  look: Look;
  /** Call after something that earns XP. */
  refresh: () => void;
  /** Shows the look at once and saves it to the account. Resolves to false when it could not be saved. */
  setLook: (look: Look) => Promise<boolean>;
};

const Context = createContext<Session | null>(null);

export function useSession(): Session {
  const s = useContext(Context);
  if (!s) throw new Error('useSession needs <ThemeRoot>');
  return s;
}

export const isStaff = (me: User | null | undefined) =>
  me?.role === 'teacher' || me?.role === 'admin';

export async function logout() {
  await browserApi.POST('/v1/auth/logout');
  rememberLook(null);
  window.location.replace('/'); // full load drops the signed-in state
}

export function SessionProvider({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const [me, setMe] = useState<User | null | undefined>(undefined);
  const [progress, setProgress] = useState<Progress | null>(null);
  const signedIn = !!me;

  useEffect(() => {
    browserApi
      .GET('/v1/me')
      .then(({ data }) => setMe(data ?? null))
      .catch(() => setMe(null));
  }, []);

  const look = useMemo<Look>(
    () => (me ? { theme: me.theme, background: me.background } : DEFAULT_LOOK),
    [me],
  );
  // The attributes of #app are only ever written here and by LOOK_SCRIPT, never as React props.
  useLayoutEffect(() => {
    if (me === undefined) return; // LOOK_SCRIPT has painted the remembered look
    applyLook(look);
    rememberLook(me ? look : null);
  }, [me, look]);

  const refresh = useCallback(() => {
    browserApi
      .GET('/v1/me/progress')
      .then(({ data }) => data && setProgress(data))
      .catch(() => {});
  }, []);
  useEffect(() => {
    if (signedIn) refresh();
  }, [signedIn, pathname, refresh]);

  const setLook = useCallback(
    async (next: Look) => {
      if (!me) return false;
      setMe({ ...me, ...next });
      const { data } = await browserApi
        .PUT('/v1/me/look', { body: next })
        .catch(() => ({ data: undefined }));
      if (!data) setMe(me);
      return !!data;
    },
    [me],
  );

  return (
    <Context
      value={useMemo(
        () => ({ me, progress, look, refresh, setLook }),
        [me, progress, look, refresh, setLook],
      )}
    >
      {children}
    </Context>
  );
}
