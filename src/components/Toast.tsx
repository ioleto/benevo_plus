'use client';

import { useState, type ReactNode } from 'react';

/** Message flottant en bas de l'écran, visible quel que soit le défilement ; peut être fermé. */
export function Toast({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(true);
  if (!open) return null;
  return (
    <div className="fixed inset-x-3 bottom-[calc(var(--tabbar)+0.75rem)] z-40 mx-auto flex max-w-md items-center gap-1 rounded-2xl shadow-xl">
      <div className="min-w-0 flex-1">{children}</div>
      <button
        type="button"
        onClick={() => setOpen(false)}
        aria-label="Fermer le message"
        className="absolute right-1 top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-xl text-xl text-black/60 hover:bg-black/5"
      >
        ×
      </button>
    </div>
  );
}
