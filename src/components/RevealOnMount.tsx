'use client';

import { useEffect, useRef, type ReactNode } from 'react';

/**
 * Fait défiler la page jusqu'à son contenu s'il n'est pas visible à l'arrivée (message affiché
 * en haut d'une page alors que l'utilisateur avait défilé, ou caché sous l'en-tête collant).
 */
export function RevealOnMount({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const box = el.getBoundingClientRect();
    const header = document.querySelector('header');
    const top = header ? header.getBoundingClientRect().bottom : 0;
    if (box.top < top || box.bottom > window.innerHeight) el.scrollIntoView({ block: 'center' });
  }, []);
  return <div ref={ref}>{children}</div>;
}
