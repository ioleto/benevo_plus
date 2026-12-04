'use client';
import { useState } from 'react';
type Config = {
  host: string;
  port: number;
  secure: boolean;
  user: string;
  password: string;
  fromName: string;
  fromAddress: string;
  warning?: string;
};
export default function SmtpSettings({ initial }: { initial: Config }) {
  const [form, setForm] = useState(initial);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const update = (key: string, value: string | boolean) => setForm({ ...form, [key]: value });
  async function run(action: string) {
    setBusy(true);
    setMessage('');
    try {
      const res = await fetch('/api/admin/settings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...form, action }),
      });
      const data = await res.json();
      setMessage(data.message || data.error || 'Erreur');
    } catch (e) {
      setMessage(String(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="card space-y-3">
      <div>
        <h2 className="text-xl font-bold">Configuration e-mail</h2>
        <p className="text-sm text-slate-500">
          La configuration enregistrée en base est prioritaire sur les variables SMTP_*.
        </p>
        {initial.warning && (
          <p role="alert" className="mt-2 rounded-lg bg-amber-50 p-2 text-sm text-amber-800">
            {initial.warning}
          </p>
        )}
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        {(
          [
            ['host', 'Hôte SMTP'],
            ['port', 'Port'],
            ['user', 'Utilisateur'],
            ['fromName', 'Nom d’expéditeur'],
            ['fromAddress', 'Adresse d’expédition'],
          ] as const
        ).map(([key, label]) => (
          <label key={key} className="space-y-1 text-sm">
            {label}
            <input
              className="w-full"
              type={key === 'port' ? 'number' : key === 'fromAddress' ? 'email' : 'text'}
              value={form[key]}
              onChange={(e) => update(key, key === 'port' ? e.target.value : e.target.value)}
            />
          </label>
        ))}
        <label className="space-y-1 text-sm">
          Mot de passe
          <input
            className="w-full"
            type="password"
            placeholder={form.password ? '•••• (inchangé)' : ''}
            value={form.password === '••••' ? '' : form.password}
            onChange={(e) => update('password', e.target.value)}
          />
        </label>
      </div>
      <label className="block text-sm">
        <input
          type="checkbox"
          checked={form.secure}
          onChange={(e) => update('secure', e.target.checked)}
        />{' '}
        Connexion sécurisée TLS
      </label>
      <div className="flex flex-wrap gap-2">
        <button type="button" className="btn-primary" disabled={busy} onClick={() => run('save')}>
          Enregistrer
        </button>
        <button type="button" className="btn-or" disabled={busy} onClick={() => run('verify')}>
          Tester la connexion
        </button>
        <button type="button" className="btn-or" disabled={busy} onClick={() => run('send')}>
          Envoyer un e-mail de test
        </button>
      </div>
      {message && (
        <p role="status" className="text-sm">
          {message}
        </p>
      )}
    </section>
  );
}
