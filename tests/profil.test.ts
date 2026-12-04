import { isValidElement, type ReactElement, type ReactNode } from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { prisma } from '@/lib/prisma';
import Profil from '@/app/app/profil/page';
import { swipe, updateProfile } from '@/server/actions';
import { POST as cron } from '@/app/api/cron/reminders/route';
import { act, as, sentEmails, type TestUser } from './context';
import { makeNeed, makeUser } from './fixtures';

type Props = {
  children?: ReactNode;
  action?: unknown;
  name?: string;
  type?: string;
  value?: string;
  defaultValue?: string;
  defaultChecked?: boolean;
};

function* walk(node: ReactNode): Generator<ReactElement<Props>> {
  if (Array.isArray(node)) for (const child of node) yield* walk(child);
  else if (isValidElement<Props>(node)) {
    yield node;
    yield* walk(node.props.children);
  }
}

/**
 * Ce que le navigateur envoie quand on clique « Enregistrer » sans rien toucher :
 * les champs texte avec leur valeur, les cases cochées avec « on », rien pour les cases décochées.
 */
async function submittedProfileForm(
  user: TestUser,
  changes: Record<string, string | boolean> = {},
) {
  const page = await as(user, () => Profil());
  const form = [...walk(page)].find(
    (el) => el.type === 'form' && el.props.action === updateProfile,
  );
  if (!form) throw new Error('formulaire du profil introuvable');
  const data = new FormData();
  for (const el of walk(form.props.children)) {
    const { name } = el.props;
    if (!name || !['input', 'textarea', 'select'].includes(el.type as string)) continue;
    if (el.props.type === 'checkbox') {
      const checked = name in changes ? changes[name] === true : Boolean(el.props.defaultChecked);
      if (checked) data.set(name, 'on');
    } else {
      data.set(name, String(changes[name] ?? el.props.value ?? el.props.defaultValue ?? ''));
    }
  }
  return data;
}

const profileOf = (id: string) =>
  prisma.user.findUniqueOrThrow({
    where: { id },
    select: {
      firstName: true,
      lastName: true,
      bio: true,
      city: true,
      showOnLeaderboard: true,
      emailNotificationsEnabled: true,
    },
  });

async function userWithProfile(showOnLeaderboard: boolean, emailNotificationsEnabled: boolean) {
  const user = await makeUser();
  await prisma.user.update({
    where: { id: user.id },
    data: {
      firstName: 'Jeanne',
      lastName: 'Dupont',
      bio: 'Je chante à la chorale.',
      city: 'Lyon',
      showOnLeaderboard,
      emailNotificationsEnabled,
    },
  });
  return user;
}

describe('profil : enregistrement', () => {
  it('bio, ville, classement et notifications survivent à un enregistrement sans modification', async () => {
    for (const [leaderboard, notifications] of [
      [true, true],
      [false, false],
      [true, false],
      [false, true],
    ]) {
      const user = await userWithProfile(leaderboard, notifications);
      const before = await profileOf(user.id);
      await as(user, async () => updateProfile(await submittedProfileForm(user)));
      expect(await profileOf(user.id)).toEqual(before);
    }
  });

  it('modifier la ville ne touche à rien d’autre', async () => {
    const user = await userWithProfile(true, true);
    await as(user, async () => updateProfile(await submittedProfileForm(user, { city: 'Lille' })));
    expect(await profileOf(user.id)).toEqual({
      firstName: 'Jeanne',
      lastName: 'Dupont',
      bio: 'Je chante à la chorale.',
      city: 'Lille',
      showOnLeaderboard: true,
      emailNotificationsEnabled: true,
    });
  });

  it('les cases cochées et décochées sont bien enregistrées', async () => {
    const user = await userWithProfile(false, true);
    await as(user, async () =>
      updateProfile(
        await submittedProfileForm(user, { leaderboard: true, emailNotifications: false }),
      ),
    );
    expect(await profileOf(user.id)).toMatchObject({
      showOnLeaderboard: true,
      emailNotificationsEnabled: false,
    });
  });
});

describe('profil : la case notifications coupe les e-mails', () => {
  afterEach(() => {
    delete process.env.CRON_SECRET;
  });

  it('plus d’e-mail d’engagement ni de rappel pour qui a décoché la case', async () => {
    const author = await makeUser();
    const volunteer = await userWithProfile(false, true);
    await as(volunteer, async () =>
      updateProfile(await submittedProfileForm(volunteer, { emailNotifications: false })),
    );
    const needId = await makeNeed({
      authorId: author.id,
      startsAt: new Date(Date.now() + 2 * 3600 * 1000),
    });

    await act(volunteer, () => swipe(needId, 'RIGHT', 'fil'));
    process.env.CRON_SECRET = 's';
    await cron(
      new Request('http://localhost/api/cron/reminders', {
        method: 'POST',
        headers: { authorization: 'Bearer s' },
      }),
    );

    expect(await prisma.commitment.count({ where: { needId } })).toBe(1);
    expect(sentEmails.filter((e) => e.to === volunteer.email)).toEqual([]);
    // L'auteur, lui, a gardé ses notifications : il est prévenu de l'engagement.
    expect(sentEmails.filter((e) => e.to === author.email).length).toBe(1);
  });

  it('plus d’alerte « participants insuffisants » pour un auteur qui a décoché la case', async () => {
    const author = await userWithProfile(false, true);
    await as(author, async () =>
      updateProfile(await submittedProfileForm(author, { emailNotifications: false })),
    );
    await makeNeed({
      authorId: author.id,
      startsAt: new Date(Date.now() + 2 * 3600 * 1000),
      minSlots: 3,
    });
    process.env.CRON_SECRET = 's';
    await cron(
      new Request('http://localhost/api/cron/reminders', {
        method: 'POST',
        headers: { authorization: 'Bearer s' },
      }),
    );
    expect(sentEmails).toEqual([]);
  });

  it('les e-mails reprennent quand on recoche la case', async () => {
    const author = await makeUser();
    const volunteer = await userWithProfile(false, false);
    await as(volunteer, async () =>
      updateProfile(await submittedProfileForm(volunteer, { emailNotifications: true })),
    );
    const needId = await makeNeed({ authorId: author.id });
    await act(volunteer, () => swipe(needId, 'RIGHT', 'fil'));
    expect(sentEmails.filter((e) => e.to === volunteer.email).length).toBe(1);
  });
});
