import { useRouter } from 'next/navigation';
import { useCallback, useEffect } from 'react';
import type { useConfirm } from '../ui';

type Ask = ReturnType<typeof useConfirm>['ask'];

/**
 * While there is unsaved work, asks before the tab closes and before any link of the site (the side menu too).
 * The returned guard does the same for a button: guard(go) runs `go` at once, or after a yes.
 */
export function useUnsaved(dirty: boolean, ask: Ask): (go: () => void) => void {
  const router = useRouter();
  const guard = useCallback(
    (go: () => void) => {
      if (!dirty) return go();
      ask({
        title: 'Rời trang mà chưa lưu?',
        body: 'Những gì cô vừa nhập hoặc sửa sẽ mất.',
        action: 'Rời trang',
        run: go,
      });
    },
    [dirty, ask],
  );

  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    // Capture phase: before Next's own click handler starts the navigation.
    const click = (e: MouseEvent) => {
      const link = e.target instanceof Element ? e.target.closest('a') : null;
      if (!link?.href || link.target || link.origin !== window.location.origin) return;
      if (e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
      e.preventDefault();
      e.stopPropagation();
      guard(() => router.push(link.pathname + link.search + link.hash));
    };
    window.addEventListener('beforeunload', warn);
    document.addEventListener('click', click, true);
    return () => {
      window.removeEventListener('beforeunload', warn);
      document.removeEventListener('click', click, true);
    };
  }, [dirty, guard, router]);

  return guard;
}
