import { isValidElement, type ReactElement, type ReactNode } from 'react';
import { FormError } from '@/components/FormError';
import { Notice } from '@/components/Notice';

type Props = Record<string, unknown> & { children?: ReactNode };

/** Parcourt l'arbre rendu par une page (composants serveur déjà évalués). */
export function* walk(node: ReactNode): Generator<ReactElement<Props> | string> {
  if (Array.isArray(node)) for (const child of node) yield* walk(child);
  else if (typeof node === 'string' || typeof node === 'number') yield String(node);
  else if (isValidElement<Props>(node)) {
    // Composants de message : développés comme le ferait React.
    if (node.type === Notice)
      return yield* walk(Notice(node.props as Parameters<typeof Notice>[0]));
    if (node.type === FormError)
      return yield* walk(FormError(node.props as Parameters<typeof FormError>[0]));
    yield node;
    yield* walk(node.props.children);
  }
}

export const textOf = (node: ReactNode) =>
  [...walk(node)].filter((n): n is string => typeof n === 'string').join('');

/** Message affiché par la page (role « alert » ou « status »), ou null. */
export function noticeOf(node: ReactNode) {
  for (const el of walk(node)) {
    if (typeof el === 'string') continue;
    if (el.props.role === 'alert' || el.props.role === 'status')
      return { role: el.props.role as string, text: textOf(el.props.children) };
  }
  return null;
}
