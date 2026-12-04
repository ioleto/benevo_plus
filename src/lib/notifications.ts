import { prisma } from '@/lib/prisma';
import { sendEmail } from '@/lib/email';

/**
 * Notifications e-mail : chacune a son interrupteur dans /app/admin (réglage global, activé par
 * défaut), et rien n'est envoyé à un utilisateur qui a décoché « Recevoir les notifications
 * e-mail » dans son profil.
 */
export const NOTIFICATIONS = [
  {
    key: 'notifyMissionAccepted',
    label: 'Engagement d’un bénévole (au bénévole et à l’auteur du besoin)',
  },
  {
    key: 'notifyMissionReminder',
    label: 'Rappel avant la mission et alerte « participants insuffisants »',
  },
  { key: 'notifyWithdrawal', label: 'Désistement d’un bénévole (à l’auteur du besoin)' },
  { key: 'notifyNeedReviewed', label: 'Besoin validé ou refusé (à son auteur)' },
  {
    key: 'notifyNeedEdited',
    label: 'Besoin modifié par un responsable ou un administrateur (à son auteur)',
  },
  { key: 'notifyMembershipApproved', label: 'Adhésion à une communauté acceptée (au membre)' },
] as const;

export type NotificationKey = (typeof NOTIFICATIONS)[number]['key'];
export type NotificationSettings = { emailEnabled: boolean } & Record<NotificationKey, boolean>;

const SETTING_KEYS = ['emailEnabled', ...NOTIFICATIONS.map((n) => n.key)];

function asBoolean(value: unknown) {
  if (typeof value === 'boolean') return value;
  if (typeof value === 'string') return value === 'true' || value === 'on' || value === '1';
  return true;
}

/** Réglages enregistrés ; tout ce qui n'a jamais été enregistré est activé. */
export async function getNotificationSettings(): Promise<NotificationSettings> {
  const rows = await prisma.setting.findMany({ where: { key: { in: SETTING_KEYS } } });
  const stored = new Map(rows.map((row) => [row.key, row.value]));
  return Object.fromEntries(
    SETTING_KEYS.map((key) => [key, stored.has(key) ? asBoolean(stored.get(key)) : true]),
  ) as NotificationSettings;
}

export async function saveNotificationSettings(settings: NotificationSettings) {
  await prisma.$transaction(
    SETTING_KEYS.map((key) => {
      const value = settings[key as keyof NotificationSettings];
      return prisma.setting.upsert({ where: { key }, update: { value }, create: { key, value } });
    }),
  );
}

/** L'e-mail de cette notification est-il envoyé à cet utilisateur ? */
export function shouldEmail(
  settings: NotificationSettings,
  key: NotificationKey,
  user: { email: string | null; emailNotificationsEnabled: boolean } | null,
): user is { email: string; emailNotificationsEnabled: true } {
  return Boolean(
    settings.emailEnabled && settings[key] && user?.email && user.emailNotificationsEnabled,
  );
}

/** Lien absolu vers l'application, si AUTH_URL est configurée. */
export function appLink(path: string) {
  const base = process.env.AUTH_URL?.replace(/\/$/, '');
  return base ? `\n\n${base}${path}` : '';
}

/**
 * Envoie une notification à un utilisateur si les réglages et sa préférence le permettent.
 * Une erreur d'envoi est journalisée mais n'interrompt pas l'action en cours.
 */
export async function notifyUser(
  userId: string,
  key: NotificationKey,
  subject: string,
  text: string,
  settings?: NotificationSettings,
) {
  try {
    const [config, user] = await Promise.all([
      settings ?? getNotificationSettings(),
      prisma.user.findUnique({
        where: { id: userId },
        select: { email: true, emailNotificationsEnabled: true },
      }),
    ]);
    if (!shouldEmail(config, key, user)) return false;
    await sendEmail(user.email, subject, text);
    return true;
  } catch (error) {
    console.error(`[notifications] Échec de « ${key} »`, error);
    return false;
  }
}
