import crypto from 'node:crypto';
import nodemailer, { type Transporter } from 'nodemailer';
import { prisma } from '@/lib/prisma';
type SmtpConfig = {
  host: string;
  port: number;
  secure: boolean;
  user: string;
  password: string;
  fromName: string;
  fromAddress: string;
  warning?: string;
};
type StoredSmtpConfig = Omit<SmtpConfig, 'password'> & {
  password?: string;
  passwordEncrypted?: string;
};
const KEY = 'smtp_config';
function encryptionKey() {
  const secret = process.env.AUTH_SECRET || process.env.NEXTAUTH_SECRET;
  if (!secret)
    throw new Error('AUTH_SECRET ou NEXTAUTH_SECRET est requis pour chiffrer le mot de passe SMTP');
  return crypto.createHash('sha256').update(secret, 'utf8').digest();
}
function encrypt(value: string) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', encryptionKey(), iv);
  const encrypted = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()]);
  return `v1:${iv.toString('base64url')}:${cipher.getAuthTag().toString('base64url')}:${encrypted.toString('base64url')}`;
}
function decrypt(value: string) {
  const [, iv, tag, data] = value.split(':');
  if (!iv || !tag || !data) throw new Error('Mot de passe SMTP chiffré invalide');
  const decipher = crypto.createDecipheriv(
    'aes-256-gcm',
    encryptionKey(),
    Buffer.from(iv, 'base64url'),
  );
  decipher.setAuthTag(Buffer.from(tag, 'base64url'));
  return Buffer.concat([
    decipher.update(Buffer.from(data, 'base64url')),
    decipher.final(),
  ]).toString('utf8');
}
export function smtpConfigFromForm(
  input: Record<string, unknown>,
  existing?: SmtpConfig,
): SmtpConfig {
  const password = String(input.password ?? '');
  return {
    host: String(input.host ?? '').trim(),
    port: Number(input.port || 587),
    secure: Boolean(input.secure),
    user: String(input.user ?? '').trim(),
    password: password && password !== '••••' ? password : existing?.password || '',
    fromName: String(input.fromName ?? 'Bénévo+').trim(),
    fromAddress: String(input.fromAddress ?? '').trim(),
  };
}
export async function getSmtpConfig(): Promise<SmtpConfig | null> {
  const setting = await prisma.setting.findUnique({ where: { key: KEY } });
  const stored = setting?.value as StoredSmtpConfig | null;
  if (stored?.host) {
    let password = stored.password || '';
    let warning = '';
    if (stored.passwordEncrypted) {
      try {
        password = decrypt(stored.passwordEncrypted);
      } catch {
        password = '';
        warning =
          'Le mot de passe SMTP ne peut plus être déchiffré avec le secret actuel. Ressaisissez-le puis enregistrez la configuration.';
      }
    }
    return {
      host: stored.host,
      port: Number(stored.port || 587),
      secure: Boolean(stored.secure),
      user: stored.user || '',
      password,
      fromName: stored.fromName || 'Bénévo+',
      fromAddress: stored.fromAddress || '',
      ...(warning ? { warning } : {}),
    };
  }
  if (!process.env.SMTP_HOST || !process.env.SMTP_FROM) return null;
  return {
    host: process.env.SMTP_HOST,
    port: Number(process.env.SMTP_PORT || 587),
    secure: Number(process.env.SMTP_PORT) === 465,
    user: process.env.SMTP_USER || '',
    password: process.env.SMTP_PASS || '',
    fromName: process.env.SMTP_FROM_NAME || 'Bénévo+',
    fromAddress: process.env.SMTP_FROM,
  };
}
export function publicSmtpConfig(config: SmtpConfig | null) {
  return config
    ? { ...config, password: config.password ? '••••' : '' }
    : {
        host: '',
        port: 587,
        secure: false,
        user: '',
        password: '',
        fromName: 'Bénévo+',
        fromAddress: '',
      };
}
export async function saveSmtpConfig(config: SmtpConfig) {
  const cleanConfig = { ...config };
  delete cleanConfig.warning;
  const value: StoredSmtpConfig = {
    ...cleanConfig,
    password: undefined,
    passwordEncrypted: config.password ? encrypt(config.password) : undefined,
  };
  await prisma.setting.upsert({
    where: { key: KEY },
    update: { value },
    create: { key: KEY, value },
  });
}
export async function createTransport(config?: SmtpConfig | null): Promise<Transporter> {
  const smtp = config === undefined ? await getSmtpConfig() : config;
  if (!smtp?.host || !smtp.fromAddress)
    throw new Error('Configuration SMTP incomplète (hôte et adresse d’expédition requis)');
  return nodemailer.createTransport({
    host: smtp.host,
    port: smtp.port,
    secure: smtp.secure,
    auth: smtp.user ? { user: smtp.user, pass: smtp.password } : undefined,
  });
}
export async function sendEmail(to: string, subject: string, text: string) {
  const smtp = await getSmtpConfig();
  if (!smtp) {
    await prisma.emailLog.create({ data: { to, subject, status: 'skipped' } });
    return;
  }
  try {
    const transporter = await createTransport(smtp);
    await transporter.sendMail({
      from: `${smtp.fromName} <${smtp.fromAddress}>`,
      to,
      subject,
      text,
    });
    await prisma.emailLog.create({ data: { to, subject, status: 'sent' } });
  } catch (error) {
    await prisma.emailLog.create({ data: { to, subject, status: 'failed', error: String(error) } });
    throw error;
  }
}
export async function sendTestEmailWithConfig(to: string, config: SmtpConfig) {
  const transporter = await createTransport(config);
  await transporter.sendMail({
    from: `${config.fromName} <${config.fromAddress}>`,
    to,
    subject: 'Test Bénévo+',
    text: 'E-mail de test.',
  });
}
