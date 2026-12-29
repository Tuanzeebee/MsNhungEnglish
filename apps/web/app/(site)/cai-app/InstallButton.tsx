'use client';

import { Icon } from '@/components/Icon';
import { useInstall } from '@/lib/install';

export function InstallButton() {
  const install = useInstall();
  if (!install) return null; // the written steps below always work
  return (
    <button
      onClick={install}
      className="mt-6 inline-flex h-12 items-center gap-2 rounded-md bg-brand px-6 text-[15px] font-bold text-white hover:bg-brand-dark"
    >
      <Icon name="download" />
      Cài app ngay
    </button>
  );
}
