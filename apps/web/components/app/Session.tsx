'use client';

import { usePathname } from 'next/navigation';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { browserApi, type Schemas, type User } from '@/lib/api';
import { applyLook, DEFAULT_LOOK, rememberedLook, rememberLook, type Look } from '@/lib/look';

export type Progress = Schemas['Progress'];

type Session = {
  /** undefined = still loading, null = guest */
  me: User | null | undefined;
  progress: Progress | null;
  /** The numbers could not be loaded. */
  progressFailed: boolean;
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

// Kept between the layouts that have their own <ThemeRoot> (app, exam, result), so moving from one to
// another does not start from "loading". Signing in and out are full page loads, which drop it.
let lastUser: User | undefined;
let lastProgress: Progress | null = null;

export function SessionProvider({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const [me, setMe] = useState<User | null | undefined>(lastUser);
  const [progress, setProgress] = useState<Progress | null>(lastProgress);
  const [progressFailed, setProgressFailed] = useState(false);
  const savedLook = useRef<Look>(lastUser ?? DEFAULT_LOOK); // what the account has: a failed save goes back to it
  const signedIn = !!me;

  useEffect(() => {
    browserApi
      .GET('/v1/me')
      .then(({ data }) => {
        if (data) savedLook.current = { theme: data.theme, background: data.background };
        setMe(data ?? null);
      })
      .catch(() => setMe(null));
  }, []);

  const look = useMemo<Look>(
    () => (me ? { theme: me.theme, background: me.background } : DEFAULT_LOOK),
    [me],
  );
  // The attributes of #app are only ever written here and by LOOK_SCRIPT, never as React props.
  useLayoutEffect(() => {
    lastUser = me ?? undefined;
    if (me === undefined) {
      applyLook(rememberedLook() ?? DEFAULT_LOOK); // LOOK_SCRIPT does not run on a soft navigation
      return;
    }
    applyLook(look);
    rememberLook(me ? look : null);
  }, [me, look]);

  const refresh = useCallback(() => {
    browserApi
      .GET('/v1/me/progress')
      .then(({ data }) => {
        if (data) setProgress((lastProgress = data));
        setProgressFailed(!data);
      })
      .catch(() => setProgressFailed(true));
  }, []);
  useEffect(() => {
    if (signedIn) refresh();
  }, [signedIn, pathname, refresh]);

  // One after another: with quick taps the last pick must also be the last one saved.
  const saving = useRef<Promise<unknown>>(Promise.resolve());
  const newest = useRef<Look>(null);
  const setLook = useCallback((next: Look) => {
    const wear = (l: Look) => setMe((m) => m && { ...m, ...l });
    newest.current = next;
    wear(next);
    const saved = saving.current.then(async () => {
      if (newest.current !== next) return true; // a newer pick is waiting
      const { data } = await browserApi
        .PUT('/v1/me/look', { body: next })
        .catch(() => ({ data: undefined }));
      if (data) savedLook.current = next;
      else if (newest.current !== next)
        return true; // the newer pick decides
      else wear(savedLook.current);
      return !!data;
    });
    saving.current = saved;
    return saved;
  }, []);

  return (
    <Context
      value={useMemo(
        () => ({ me, progress, progressFailed, look, refresh, setLook }),
        [me, progress, progressFailed, look, refresh, setLook],
      )}
    >
      {children}
    </Context>
  );
}
