'use server';

import { revalidatePath } from 'next/cache';
import { prisma } from '@/lib/prisma';
import { requireAdmin } from '@/lib/admin';
import { sendEmail } from '@/lib/email';
import {
  NOTIFICATIONS,
  saveNotificationSettings,
  type NotificationSettings,
} from '@/lib/notifications';

/**
 * Enregistre les interrupteurs de notification. Une case décochée est absente du formulaire :
 * chaque réglage est donc lu explicitement (absent = désactivé). La configuration SMTP a son
 * propre formulaire et n'est pas touchée ici.
 */
export async function saveSettings(formData: FormData) {
  await requireAdmin();
  const settings = Object.fromEntries(
    ['emailEnabled', ...NOTIFICATIONS.map((n) => n.key)].map((key) => [
      key,
      formData.get(key) === 'on',
    ]),
  ) as NotificationSettings;
  await saveNotificationSettings(settings);
  revalidatePath('/app/admin');
}

export async function sendTestEmail(formData: FormData) {
  const admin = await requireAdmin();
  const to = String(formData.get('to') || admin.email || '');
  if (to) await sendEmail(to, 'Test Bénévo+', 'E-mail de test.');
  revalidatePath('/app/admin');
}

/** Suspend ou réactive un compte. Un administrateur ne peut pas suspendre son propre compte. */
export async function setUserSuspended(formData: FormData) {
  const admin = await requireAdmin();
  const id = String(formData.get('id') ?? '');
  const suspended = formData.get('suspended') === 'true';
  if (!id) return;
  if (suspended && id === admin.id)
    throw new Error('Vous ne pouvez pas suspendre votre propre compte.');
  await prisma.user.update({ where: { id }, data: { suspended } });
  revalidatePath('/app/admin');
  revalidatePath('/app/admin/users');
}

export async function deleteCommunity(formData: FormData) {
  await requireAdmin();
  await prisma.community.delete({
    where: { id: String(formData.get('id')) },
  });
  revalidatePath('/app/admin');
}
