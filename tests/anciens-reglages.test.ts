import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { prisma } from '@/lib/prisma';
import { NOTIFICATIONS, getNotificationSettings } from '@/lib/notifications';

const MIGRATION = path.join(
  'prisma/migrations/20261204150000_suppression_anciens_reglages/migration.sql',
);
const OBSOLETE = [
  'messageEmailMode',
  'notifyMessageReceived',
  'notifyMissionPublished',
  'notifyVolunteerOnCommitment',
  'notifyAuthorOnCommitment',
  'commitmentVolunteerEmail',
  'commitmentAuthorEmail',
  '$ACTION_ID_7f3a9c',
  '$ACTION_REF_1',
];
const IN_USE = ['emailEnabled', ...NOTIFICATIONS.map((n) => n.key), 'smtp_config'];
const MARKERS = ['migration_fuseau_paris'];

/** Fichiers source (.ts, .tsx) de src/. */
function sources(dir = 'src'): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return sources(full);
    return /\.tsx?$/.test(entry.name) ? [full] : [];
  });
}

describe('migration « suppression_anciens_reglages »', () => {
  it('supprime les anciennes clés et garde celles en service', async () => {
    for (const key of [...OBSOLETE, ...IN_USE, ...MARKERS])
      await prisma.setting.create({ data: { key, value: key === 'emailEnabled' ? false : true } });

    await prisma.$executeRawUnsafe(readFileSync(MIGRATION, 'utf8'));

    const left = (await prisma.setting.findMany()).map((s) => s.key).sort();
    expect(left).toEqual([...IN_USE, ...MARKERS].sort());
    // Les valeurs enregistrées des réglages en service sont conservées.
    expect((await getNotificationSettings()).emailEnabled).toBe(false);
  });

  it('peut être rejouée sans effet', async () => {
    await prisma.setting.create({ data: { key: 'notifyWithdrawal', value: false } });
    const sql = readFileSync(MIGRATION, 'utf8');
    await prisma.$executeRawUnsafe(sql);
    await prisma.$executeRawUnsafe(sql);
    expect(await prisma.setting.findMany({ select: { key: true, value: true } })).toEqual([
      { key: 'notifyWithdrawal', value: false },
    ]);
  });

  it('aucune clé supprimée n’est encore lue par le code', () => {
    const code = sources()
      .map((file) => readFileSync(file, 'utf8'))
      .join('\n');
    for (const key of OBSOLETE.filter((k) => !k.startsWith('$')))
      expect(code.includes(`'${key}'`) || code.includes(`"${key}"`), key).toBe(false);
  });
});
