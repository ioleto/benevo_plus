import Link from 'next/link';
import { requireUser } from '@/lib/session';
import { skippedNeeds } from '@/lib/feed';
import { formatCardDateTime } from '@/lib/dates';
import { noticeFrom } from '@/lib/messages';
import { Notice } from '@/components/Notice';
import { unskip } from '@/server/actions';

/** Missions passées dans le fil et encore proposables : on peut les y remettre. */
export default async function MissionsPassees({
  searchParams,
}: {
  searchParams?: Promise<{ erreur?: string; ok?: string }>;
}) {
  const notice = noticeFrom(await searchParams);
  const user = await requireUser();
  const now = new Date();
  const needs = await skippedNeeds(user.id, now);
  return (
    <div className="mx-auto max-w-2xl space-y-5">
      <Link href="/app" className="cible text-sm underline">
        ← Retour au fil
      </Link>
      <div>
        <h1 className="text-3xl font-bold">Missions passées</h1>
        <p className="mt-2 text-black/70">
          Les missions que vous avez passées ne reviennent pas d’elles-mêmes dans le fil. Remettez-y
          celles qui vous intéressent finalement.
        </p>
      </div>
      <Notice notice={notice} />
      {needs.length === 0 ? (
        <div className="card text-center text-black/70">Aucune mission passée à récupérer.</div>
      ) : (
        <ul className="space-y-3">
          {needs.map((n) => (
            <li key={n.id} className="card flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0">
                <h2 className="text-lg font-bold">
                  <Link href={`/app/besoins/${n.id}`} className="cible hover:underline">
                    {n.title}
                  </Link>
                </h2>
                <p className="text-sm text-black/60">
                  {n.startsAt ? (
                    <time dateTime={n.startsAt.toISOString()}>
                      {formatCardDateTime(n.startsAt, now)}
                    </time>
                  ) : (
                    'Sans date fixe'
                  )}
                  {' · '}
                  {n.city ?? 'À proximité'}
                  {n.community ? ` · ${n.community.name}` : ''}
                </p>
              </div>
              <form action={unskip.bind(null, n.id, 'liste')}>
                <button className="btn border border-slate-300 text-[#14213d] hover:bg-slate-50">
                  Remettre dans le fil
                </button>
              </form>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
