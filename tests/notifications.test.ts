import { isValidElement, type ReactElement, type ReactNode } from 'react';
import { describe, expect, it } from 'vitest';
import { prisma } from '@/lib/prisma';
import AdminPage from '@/app/app/admin/page';
import { saveSettings } from '@/app/app/admin/actions';
import { approveMember, reviewNeed, swipe, withdraw } from '@/server/actions';
import { POST as cron } from '@/app/api/cron/reminders/route';
import { getSmtpConfig, saveSmtpConfig } from '@/lib/email';
import { NOTIFICATIONS, getNotificationSettings, type NotificationKey } from '@/lib/notifications';
import { act, as, sentEmails, type TestUser } from './context';
import { addMember, makeCommunity, makeNeed, makeUser } from './fixtures';

const ALL = ['emailEnabled', ...NOTIFICATIONS.map((n) => n.key)];
const HOUR = 3600 * 1000;

async function setSettings(overrides: Partial<Record<string, boolean>>) {
  for (const key of ALL) {
    const value = overrides[key] ?? true;
    await prisma.setting.upsert({ where: { key }, update: { value }, create: { key, value } });
  }
}

const mailsTo = (user: TestUser) => sentEmails.filter((e) => e.to === user.email);

async function disableUserEmails(user: TestUser) {
  await prisma.user.update({ where: { id: user.id }, data: { emailNotificationsEnabled: false } });
}

/** Scénarios : chacun déclenche une notification et renvoie son destinataire. */
const scenarios: Record<
  'notifyWithdrawal' | 'notifyNeedReviewed' | 'notifyMembershipApproved',
  () => Promise<TestUser>
> = {
  async notifyWithdrawal() {
    const author = await makeUser();
    const volunteer = await makeUser();
    const needId = await makeNeed({ authorId: author.id });
    await prisma.commitment.create({ data: { userId: volunteer.id, needId } });
    await as(volunteer, () => withdraw(needId));
    return author;
  },
  async notifyNeedReviewed() {
    const author = await makeUser();
    const manager = await makeUser();
    const c = await makeCommunity();
    await addMember(author.id, c);
    await addMember(manager.id, c, 'MANAGER');
    const needId = await makeNeed({ authorId: author.id, communityId: c, status: 'PENDING' });
    await as(manager, () => reviewNeed(needId, true));
    return author;
  },
  async notifyMembershipApproved() {
    const manager = await makeUser();
    const member = await makeUser();
    const c = await makeCommunity({ memberApprovalRequired: true });
    await addMember(manager.id, c, 'OWNER');
    await addMember(member.id, c, 'MEMBER', false);
    const m = await prisma.membership.findFirstOrThrow({ where: { userId: member.id } });
    await as(manager, () => approveMember(m.id));
    return member;
  },
};

describe('nouvelles notifications', () => {
  it('désistement : l’auteur est prévenu', async () => {
    const author = await scenarios.notifyWithdrawal();
    expect(mailsTo(author).map((e) => e.subject)).toEqual([expect.stringMatching(/^Désistement/)]);
  });

  it('pas d’e-mail si on n’était pas engagé', async () => {
    const author = await makeUser();
    const user = await makeUser();
    const needId = await makeNeed({ authorId: author.id });
    await as(user, () => withdraw(needId));
    expect(sentEmails).toEqual([]);
  });

  it('besoin validé ou refusé : l’auteur est prévenu, une seule fois', async () => {
    const author = await makeUser();
    const manager = await makeUser();
    const c = await makeCommunity();
    await addMember(author.id, c);
    await addMember(manager.id, c, 'MANAGER');
    const ok = await makeNeed({ authorId: author.id, communityId: c, status: 'PENDING' });
    const ko = await makeNeed({ authorId: author.id, communityId: c, status: 'PENDING' });
    await Promise.all([
      as(manager, () => reviewNeed(ok, true)),
      as(manager, () => reviewNeed(ok, true)),
    ]);
    await as(manager, () => reviewNeed(ko, false));
    const subjects = mailsTo(author).map((e) => e.subject);
    expect(subjects.filter((s) => s.endsWith('est publié'))).toHaveLength(1);
    expect(subjects.filter((s) => s.includes('n’a pas été retenu'))).toHaveLength(1);
  });

  it('adhésion acceptée : le membre est prévenu, une seule fois', async () => {
    const member = await scenarios.notifyMembershipApproved();
    const m = await prisma.membership.findFirstOrThrow({ where: { userId: member.id } });
    const manager = await prisma.membership.findFirstOrThrow({
      where: { communityId: m.communityId, role: 'OWNER' },
    });
    await as({ id: manager.userId, role: 'USER', onboarded: true }, () => approveMember(m.id));
    expect(mailsTo(member).map((e) => e.subject)).toEqual([expect.stringMatching(/^Bienvenue/)]);
  });
});

describe('interrupteurs de l’admin et préférence de l’utilisateur', () => {
  for (const key of Object.keys(scenarios) as (keyof typeof scenarios)[]) {
    it(`${key} : coupé par son interrupteur, par l’interrupteur général, par la préférence`, async () => {
      await setSettings({ [key]: false });
      expect(mailsTo(await scenarios[key]())).toEqual([]);

      await setSettings({ emailEnabled: false });
      expect(mailsTo(await scenarios[key]())).toEqual([]);

      await setSettings({});
      const before = sentEmails.length;
      const recipient = await scenarios[key]();
      expect(mailsTo(recipient)).toHaveLength(1);
      expect(sentEmails.length).toBe(before + 1);
    });
  }

  it('la préférence « notifications e-mail » du destinataire est respectée', async () => {
    await setSettings({});
    const author = await makeUser();
    await disableUserEmails(author);
    const volunteer = await makeUser();
    const needId = await makeNeed({ authorId: author.id });
    await prisma.commitment.create({ data: { userId: volunteer.id, needId } });
    await as(volunteer, () => withdraw(needId));
    expect(mailsTo(author)).toEqual([]);
  });

  it('un interrupteur coupé ne coupe pas les autres', async () => {
    await setSettings({ notifyWithdrawal: false });
    expect(mailsTo(await scenarios.notifyNeedReviewed())).toHaveLength(1);
    expect(mailsTo(await scenarios.notifyMembershipApproved())).toHaveLength(1);
  });

  it('engagement : coupé par « notifyMissionAccepted »', async () => {
    await setSettings({ notifyMissionAccepted: false });
    const author = await makeUser();
    const volunteer = await makeUser();
    const needId = await makeNeed({ authorId: author.id });
    await act(volunteer, () => swipe(needId, 'RIGHT', 'fil'));
    expect(sentEmails).toEqual([]);
  });

  it('rappels et alertes du cron : coupés par « notifyMissionReminder » et par l’interrupteur général', async () => {
    process.env.CRON_SECRET = 's';
    const call = () =>
      cron(
        new Request('http://localhost/api/cron/reminders', {
          method: 'POST',
          headers: { authorization: 'Bearer s' },
        }),
      );
    const author = await makeUser();
    const volunteer = await makeUser();
    const needId = await makeNeed({
      authorId: author.id,
      startsAt: new Date(Date.now() + 2 * HOUR),
      minSlots: 3,
    });
    await prisma.commitment.create({ data: { userId: volunteer.id, needId } });

    for (const off of ['notifyMissionReminder', 'emailEnabled']) {
      await setSettings({ [off]: false });
      await call();
      expect(sentEmails).toEqual([]);
    }
    // Réactivés : les rappels non envoyés partent au passage suivant.
    await setSettings({});
    await call();
    expect(mailsTo(volunteer)).toHaveLength(1);
    expect(mailsTo(author)).toHaveLength(1);
    delete process.env.CRON_SECRET;
  });
});

describe('formulaire de l’admin', () => {
  type Props = { children?: ReactNode; name?: string; defaultChecked?: boolean; action?: unknown };
  function* walk(node: ReactNode): Generator<ReactElement<Props>> {
    if (Array.isArray(node)) for (const child of node) yield* walk(child);
    else if (isValidElement<Props>(node)) {
      yield node;
      yield* walk(node.props.children);
    }
  }

  it('affiche les valeurs enregistrées et propose chaque interrupteur', async () => {
    const admin = await makeUser({ role: 'ADMIN' });
    await setSettings({ notifyWithdrawal: false, emailEnabled: false });
    const page = await as(admin, () => AdminPage());
    const form = [...walk(page)].find(
      (el) => el.type === 'form' && el.props.action === saveSettings,
    );
    const boxes = Object.fromEntries(
      [...walk(form!.props.children)]
        .filter((el) => el.type === 'input' && el.props.name)
        .map((el) => [el.props.name, el.props.defaultChecked]),
    );
    expect(Object.keys(boxes).sort()).toEqual([...ALL].sort());
    expect(boxes).toMatchObject({
      emailEnabled: false,
      notifyWithdrawal: false,
      notifyNeedReviewed: true,
    });
  });

  it('une case décochée est enregistrée comme désactivée, et la configuration SMTP est conservée', async () => {
    process.env.AUTH_SECRET = 'secret-de-test';
    const admin = await makeUser({ role: 'ADMIN' });
    await saveSmtpConfig({
      host: 'smtp.example.org',
      port: 587,
      secure: false,
      user: 'u',
      password: 'p',
      fromName: 'Bénévo+',
      fromAddress: 'noreply@example.org',
    });
    const form = new FormData();
    for (const key of ALL) if (key !== 'notifyNeedReviewed') form.set(key, 'on');
    await as(admin, () => saveSettings(form));

    const settings = await getNotificationSettings();
    expect(settings.notifyNeedReviewed).toBe(false);
    expect(settings.notifyWithdrawal).toBe(true);
    expect(await getSmtpConfig()).toMatchObject({ host: 'smtp.example.org', password: 'p' });
  });

  it('tout est activé tant que rien n’a été enregistré', async () => {
    const settings = await getNotificationSettings();
    for (const key of ALL) expect(settings[key as NotificationKey | 'emailEnabled']).toBe(true);
  });
});
