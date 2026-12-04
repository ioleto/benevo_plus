'use client';
import { useState } from 'react';
type Participant = {
  id: string;
  name: string | null;
  firstName: string | null;
  lastName: string | null;
  image: string | null;
};
export function NeedParticipants({
  participants,
  slots,
}: {
  participants: Participant[];
  slots: number;
}) {
  const [open, setOpen] = useState(false);
  const label = (p: Participant) =>
    p.name || [p.firstName, p.lastName].filter(Boolean).join(' ') || 'Bénévole';
  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen(!open)}
        aria-expanded={open}
        aria-haspopup="dialog"
        className="cible text-left text-sm underline decoration-dotted underline-offset-2"
      >
        {participants.length}/{slots} inscrits
      </button>
      {open && (
        <div
          role="dialog"
          aria-label="Bénévoles inscrits"
          className="absolute right-0 z-20 mt-2 w-72 rounded-2xl border bg-white p-4 shadow-xl"
        >
          <div className="flex items-center justify-between">
            <h3 className="font-bold">Bénévoles inscrits</h3>
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label="Fermer"
              className="cible-icone -mr-3 rounded-full text-xl hover:bg-black/5"
            >
              ×
            </button>
          </div>
          {participants.length === 0 ? (
            <p className="mt-4 text-sm">Aucun bénévole inscrit pour le moment.</p>
          ) : (
            <ul className="mt-3 space-y-3">
              {participants.map((p) => (
                <li key={p.id} className="flex items-center gap-3 text-sm">
                  {p.image ? (
                    <img src={p.image} alt="" className="h-8 w-8 rounded-full object-cover" />
                  ) : (
                    <span className="flex h-8 w-8 items-center justify-center rounded-full bg-[#fbf7ef]">
                      {label(p).charAt(0)}
                    </span>
                  )}
                  <span>{label(p)}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
