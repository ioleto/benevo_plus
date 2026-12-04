import { AsyncLocalStorage } from 'node:async_hooks';

export type TestUser = {
  id: string;
  role: 'USER' | 'ADMIN';
  email?: string | null;
  onboarded: boolean;
};

type Context = {
  currentUser: AsyncLocalStorage<TestUser>;
  sentEmails: { to: string; subject: string; text: string }[];
};

// Stocké sur globalThis : une seule instance, que le module soit importé par le setup ou par un test.
const g = globalThis as unknown as { __benevoTest?: Context };
g.__benevoTest ??= { currentUser: new AsyncLocalStorage<TestUser>(), sentEmails: [] };

export const { currentUser, sentEmails } = g.__benevoTest;

/** Exécute `fn` en tant que `user` (comme si sa session était active). */
export function as<T>(user: TestUser, fn: () => Promise<T>) {
  return currentUser.run(user, fn);
}

/**
 * Comme as(), pour une action qui se termine par redirect() (mock : erreur « REDIRECT:url »).
 * Renvoie l'URL de redirection, ou null si l'action n'a pas redirigé.
 */
export async function act(user: TestUser, fn: () => Promise<unknown>): Promise<string | null> {
  try {
    await as(user, fn);
    return null;
  } catch (error) {
    const match = /^REDIRECT:(.*)$/.exec((error as Error).message);
    if (match) return match[1];
    throw error;
  }
}
