import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { prisma } from '@/lib/prisma';
import { setUserSuspended } from '@/app/app/admin/actions';
import { POST as cron } from '@/app/api/cron/reminders/route';
import { as, sentEmails } from './context';
import { makeNeed, makeUser } from './fixtures';

describe('administration des comptes', () => {
  const form = (id: string, suspended: boolean) => {
    const f = new FormData();
    f.set('id', id);
    f.set('suspended', String(suspended));
    return f;
  };
  const isSuspended = async (id: string) =>
    (await prisma.user.findUniqueOrThrow({ where: { id } })).suspended;

  it('un admin suspend puis réactive un compte', async () => {
    const admin = await makeUser({ role: 'ADMIN' });
    const user = await makeUser();
    await as(admin, () => setUserSuspended(form(user.id, true)));
    expect(await isSuspended(user.id)).toBe(true);
    await as(admin, () => setUserSuspended(form(user.id, false)));
    expect(await isSuspended(user.id)).toBe(false);
  });

  it('un admin ne peut pas se suspendre lui-même', async () => {
    const admin = await makeUser({ role: 'ADMIN' });
    await expect(as(admin, () => setUserSuspended(form(admin.id, true)))).rejects.toThrow();
    expect(await isSuspended(admin.id)).toBe(false);
  });

  it('un non-admin ne peut rien faire', async () => {
    const user = await makeUser();
    const target = await makeUser();
    await expect(as(user, () => setUserSuspended(form(target.id, true)))).rejects.toThrow(
      'NOT_FOUND',
    );
    expect(await isSuspended(target.id)).toBe(false);
  });
});

describe('/api/cron/reminders', () => {
  const call = (auth?: string) =>
    cron(
      new Request('http://localhost/api/cron/reminders', {
        method: 'POST',
        headers: auth ? { authorization: auth } : {},
      }),
    );

  beforeEach(() => {
    process.env.CRON_SECRET = 'secret-de-test';
  });
  afterEach(() => {
    delete process.env.CRON_SECRET;
  });

  it('401 sans le bon secret, et 401 si CRON_SECRET est absent', async () => {
    expect((await call()).status).toBe(401);
    expect((await call('Bearer mauvais')).status).toBe(401);
    delete process.env.CRON_SECRET;
    expect((await call('Bearer undefined')).status).toBe(401);
    expect((await call('Bearer ')).status).toBe(401);
  });

  it('envoie chaque rappel et chaque alerte une seule fois, même en cas d’appels simultanés', async () => {
    const author = await makeUser();
    const [a, b] = [await makeUser(), await makeUser()];
    const needId = await makeNeed({
      authorId: author.id,
      startsAt: new Date(Date.now() + 2 * 3600 * 1000),
      minSlots: 3,
    });
    await prisma.commitment.createMany({
      data: [
        { userId: a.id, needId },
        { userId: b.id, needId },
      ],
    });

    const responses = await Promise.all([1, 2, 3].map(() => call('Bearer secret-de-test')));
    expect(responses.every((r) => r.status === 200)).toBe(true);
    await call('Bearer secret-de-test');

    expect(sentEmails.filter((e) => e.subject.startsWith('Rappel')).length).toBe(2);
    expect(sentEmails.filter((e) => e.subject.startsWith('Participants insuffisants')).length).toBe(
      1,
    );
  });

  it('ignore les besoins hors fenêtre de 24 h ou non publiés', async () => {
    const author = await makeUser();
    const v = await makeUser();
    const later = await makeNeed({
      authorId: author.id,
      startsAt: new Date(Date.now() + 48 * 3600 * 1000),
    });
    const pending = await makeNeed({
      authorId: author.id,
      status: 'PENDING',
      startsAt: new Date(Date.now() + 3600 * 1000),
    });
    await prisma.commitment.createMany({
      data: [
        { userId: v.id, needId: later },
        { userId: v.id, needId: pending },
      ],
    });
    await call('Bearer secret-de-test');
    expect(sentEmails).toEqual([]);
  });
});
