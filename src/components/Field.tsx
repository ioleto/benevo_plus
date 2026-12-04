import type { ReactNode } from 'react';

/**
 * Champ avec un libellé visible, associé au contrôle qu'il contient. Un texte indicatif
 * (placeholder) ne suffit pas : il disparaît dès la saisie et n'est pas toujours lu.
 */
export function Field({
  label,
  hint,
  className = '',
  children,
}: {
  label: string;
  hint?: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <label className={`flex flex-col gap-1 text-sm ${className}`}>
      <span className="font-semibold">
        {label}
        {hint && <span className="font-normal text-black/60"> ({hint})</span>}
      </span>
      {children}
    </label>
  );
}
