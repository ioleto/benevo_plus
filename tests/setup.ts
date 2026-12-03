import { afterAll, beforeEach, vi } from 'vitest';
import { testDatabaseUrl } from './test-database';
import { sentEmails } from './context';

// Avant tout import de @/lib/prisma.
process.env.DATABASE_URL = testDatabaseUrl();

// Session : l'utilisateur « connecté » est celui passé à as() (voir context.ts).
vi.mock('@/lib/session', async () => {
  const { currentUser } = await import('./context');
  return {
    requireUser: async () => {
      const user = currentUser.getStore();
      if (!user) throw new Error('REDIRECT:/connexion');
      return user;
    },
  };
});

vi.mock('@/lib/admin', async () => {
  const { currentUser } = await import('./context');
  return {
    requireAdmin: async () => {
      const user = currentUser.getStore();
      if (user?.role !== 'ADMIN') throw new Error('NOT_FOUND');
      const { prisma } = await import('@/lib/prisma');
      return prisma.user.findUniqueOrThrow({ where: { id: user.id } });
    },
  };
});

vi.mock('@/auth', async () => {
  const { currentUser } = await import('./context');
  return {
    auth: async () => {
      const user = currentUser.getStore();
      return user ? { user } : null;
    },
    signIn: vi.fn(),
    signOut: vi.fn(),
  };
});

vi.mock('next/cache', () => ({ revalidatePath: vi.fn(), revalidateTag: vi.fn() }));

vi.mock('next/navigation', () => ({
  redirect: (url: string) => {
    throw new Error(`REDIRECT:${url}`);
  },
  notFound: () => {
    throw new Error('NOT_FOUND');
  },
}));

vi.mock('@/lib/email', async (importOriginal) => {
  const { sentEmails } = await import('./context');
  // Seul l'envoi est simulé : la configuration SMTP (lecture, enregistrement) reste la vraie.
  return {
    ...(await importOriginal<typeof import('@/lib/email')>()),
    sendEmail: async (to: string, subject: string, text: string) => {
      sentEmails.push({ to, subject, text });
    },
  };
});

beforeEach(async () => {
  sentEmails.length = 0;
  const { prisma } = await import('@/lib/prisma');
  const tables = await prisma.$queryRaw<{ tablename: string }[]>`
    SELECT tablename FROM pg_tables
    WHERE schemaname = current_schema() AND tablename <> '_prisma_migrations'`;
  await prisma.$executeRawUnsafe(
    `TRUNCATE ${tables.map((t) => `"${t.tablename}"`).join(', ')} CASCADE`,
  );
});

afterAll(async () => {
  const { prisma } = await import('@/lib/prisma');
  await prisma.$disconnect();
});
