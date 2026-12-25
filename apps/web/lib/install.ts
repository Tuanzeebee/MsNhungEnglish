import { useSyncExternalStore } from 'react';

// Chrome/Edge fire this once per page load when the site can be installed. Safari never does.
type InstallPrompt = Event & { prompt(): Promise<unknown> };

let current: InstallPrompt | null = null;
const listeners = new Set<() => void>();
function set(next: InstallPrompt | null) {
  current = next;
  listeners.forEach((l) => l());
}

// Listens from module load (the Header imports this), so the event is kept while moving between pages.
if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (e) => set(e as InstallPrompt));
  window.addEventListener('appinstalled', () => set(null));
}

function subscribe(l: () => void) {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
}

/** Opens the browser's install dialog, or null when the browser has none to offer. */
export function useInstall(): (() => void) | null {
  const prompt = useSyncExternalStore(
    subscribe,
    () => current,
    () => null,
  );
  if (!prompt) return null;
  return () => {
    set(null); // an event can only be used once; Chrome sends a new one if the user declines
    void prompt.prompt();
  };
}
