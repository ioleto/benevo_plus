import type { Notice as NoticeData } from '@/lib/messages';
import { RevealOnMount } from '@/components/RevealOnMount';
import { Toast } from '@/components/Toast';

const TONES = {
  erreur: { role: 'alert', colors: 'border-red-200 bg-red-50 text-red-800' },
  succes: { role: 'status', colors: 'border-emerald-200 bg-emerald-50 text-emerald-900' },
} as const;

/**
 * Message après une action : erreur (role « alert », annoncée tout de suite) ou confirmation
 * (role « status »). Dans la page par défaut ; `floating` : en bas de l'écran (fil).
 */
export function Notice({
  notice,
  floating = false,
}: {
  notice: NoticeData | null;
  floating?: boolean;
}) {
  if (!notice) return null;
  const { role, colors } = TONES[notice.tone];
  const body = (
    <p
      role={role}
      className={`rounded-xl border p-3 text-sm ${colors} ${floating ? 'pr-12' : 'mt-4'}`}
    >
      {notice.text}
    </p>
  );
  return floating ? <Toast>{body}</Toast> : <RevealOnMount>{body}</RevealOnMount>;
}
