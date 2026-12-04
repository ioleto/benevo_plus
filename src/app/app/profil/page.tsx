import { prisma } from '@/lib/prisma';
import { requireUser } from '@/lib/session';
import { haloFor, nextHalo, BADGES } from '@/lib/gamification';
import { updateProfile, deleteAccount } from '@/server/actions';
import Link from 'next/link';
import { PROFILE_LINKS } from '@/lib/navigation';
import { Field } from '@/components/Field';

// Le formulaire doit envoyer TOUS les champs lus par updateProfile : une case décochée
// est absente du formulaire et vaut « non ». Voir tests/profil.test.ts.
const ADMIN_LINK = { href: '/app/admin', label: 'Administration', hint: 'Modération et réglages' };

export default async function Profil() {
  const u = await requireUser();
  const db = await prisma.user.findUniqueOrThrow({
    where: { id: u.id },
    include: { badges: true },
  });
  const halo = haloFor(db.points),
    next = nextHalo(db.points);
  return (
    <div className="mx-auto max-w-2xl space-y-5">
      <h1 className="text-3xl font-bold">{db.name ?? 'Mon profil'}</h1>
      <div className="card flex items-center gap-5">
        <div className="text-5xl">{halo.emoji}</div>
        <div>
          <p className="text-2xl font-bold">{db.points} points</p>
          <p>
            {halo.name}
            {next && (
              <span className="text-black/60">
                {' '}
                · encore {next.min - db.points} pour {next.name}
              </span>
            )}
          </p>
        </div>
      </div>
      {/* Sur mobile, la barre d'onglets n'a que 5 places : ces pages s'atteignent d'ici. */}
      <nav aria-labelledby="raccourcis" className="card p-2">
        <h2 id="raccourcis" className="sr-only">
          Raccourcis
        </h2>
        <ul className="divide-y divide-slate-100">
          {[...PROFILE_LINKS, ...(u.role === 'ADMIN' ? [ADMIN_LINK] : [])].map((link) => (
            <li key={link.href}>
              <Link
                href={link.href}
                className="flex min-h-11 items-center justify-between gap-3 rounded-2xl px-3 py-2 hover:bg-[#fbf7ef]"
              >
                <span>
                  <span className="block font-semibold">{link.label}</span>
                  <span className="block text-sm text-black/60">{link.hint}</span>
                </span>
                <span aria-hidden="true">›</span>
              </Link>
            </li>
          ))}
        </ul>
      </nav>
      <form action={updateProfile} className="card space-y-3">
        <h2 className="text-xl font-bold">Mes informations</h2>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Prénom">
            <input
              name="firstName"
              defaultValue={db.firstName ?? ''}
              maxLength={60}
              className="w-full rounded-xl border p-3"
            />
          </Field>
          <Field label="Nom">
            <input
              name="lastName"
              defaultValue={db.lastName ?? ''}
              maxLength={60}
              className="w-full rounded-xl border p-3"
            />
          </Field>
        </div>
        <Field label="Présentation" hint="facultatif">
          <textarea
            name="bio"
            defaultValue={db.bio ?? ''}
            placeholder="Une phrase sur vous"
            maxLength={280}
            className="w-full rounded-xl border p-3"
          />
        </Field>
        <Field label="Ville" hint="facultatif">
          <input
            name="city"
            defaultValue={db.city ?? ''}
            maxLength={80}
            className="w-full rounded-xl border p-3"
          />
        </Field>
        <label className="flex min-h-11 items-center gap-3">
          <input type="checkbox" name="leaderboard" defaultChecked={db.showOnLeaderboard} />
          Apparaître au classement
        </label>
        <label className="flex min-h-11 items-center gap-3">
          <input
            type="checkbox"
            name="emailNotifications"
            defaultChecked={db.emailNotificationsEnabled}
          />
          Recevoir les notifications e-mail
        </label>
        <button className="btn-primary">Enregistrer</button>
      </form>
      <div className="card">
        <h2 className="text-xl font-bold">Badges</h2>
        <div className="mt-3 flex flex-wrap gap-3">
          {db.badges.map((b) => (
            <span className="rounded-full bg-[#fbf7ef] px-3 py-2 text-sm" key={b.id}>
              {BADGES[b.badge]?.emoji} {BADGES[b.badge]?.label ?? b.badge}
            </span>
          ))}
        </div>
      </div>
      <section id="parametres" className="card">
        <h2 className="text-xl font-bold">Paramètres</h2>
        <p className="text-sm text-black/60">Gérez vos données personnelles.</p>
        <div className="mt-4 flex flex-wrap gap-3">
          <a href="/api/rgpd/export" className="btn-or" download>
            Télécharger mes données (JSON)
          </a>
          <form action={deleteAccount}>
            <button className="btn border border-red-200 text-red-700">Supprimer mon compte</button>
          </form>
        </div>
      </section>
    </div>
  );
}
