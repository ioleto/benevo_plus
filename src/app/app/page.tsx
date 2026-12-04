import Link from 'next/link';
import { requireUser } from '@/lib/session';
import { swipe } from '@/server/actions';
import { FEED_MAX, FEED_PAGE, feedLimit, feedNeeds } from '@/lib/feed';
import { formatCardDateTime } from '@/lib/dates';
import { noticeFrom } from '@/lib/messages';
import { Notice } from '@/components/Notice';

const recurrenceLabels: Record<string, string> = {
  NONE: '',
  DAILY: 'Chaque jour',
  WEEKLY: 'Chaque semaine',
  BIWEEKLY: 'Toutes les deux semaines',
  MONTHLY: 'Chaque mois',
};

export default async function AppHome({
  searchParams,
}: {
  searchParams?: Promise<{ n?: string; erreur?: string; ok?: string }>;
}) {
  const params = await searchParams;
  const notice = noticeFrom(params);
  const user = await requireUser();
  const limit = feedLimit(params?.n);
  const now = new Date();
  const { needs, hasMore } = await feedNeeds(user.id, limit, now);

  return (
    <div className="space-y-7">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-sm font-bold uppercase tracking-[.18em] text-or-texte">
            Le fil du coup de main
          </p>
          <h1 className="mt-2 text-3xl font-extrabold tracking-tight sm:text-4xl">
            À qui dire oui aujourd’hui ?
          </h1>
          <p className="mt-2 max-w-xl text-slate-600">
            Des missions près de chez vous, à votre rythme.
          </p>
        </div>
        <Link href="/app/besoins/nouveau" className="btn-primary">
          Publier un besoin
        </Link>
      </div>
      <Notice notice={notice} floating />
      {needs.length === 0 ? (
        <div className="card py-12 text-center">
          <p className="text-4xl" aria-hidden="true">
            ☀
          </p>
          <h2 className="mt-4 text-xl font-bold">Le fil est à jour</h2>
          <p className="mx-auto mt-2 max-w-md text-slate-600">
            Aucune nouvelle mission pour le moment. Revenez bientôt ou publiez votre propre besoin.
          </p>
        </div>
      ) : (
        <div className="grid gap-5 md:grid-cols-2">
          {needs.map((n) => {
            const full = n.commitments.length >= n.slots;
            // Date commencée d'une série, en attendant que le cron crée la suivante.
            const started = n.startsAt !== null && n.startsAt <= now;
            return (
              <article className="card flex flex-col" key={n.id}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="badge">{n.category}</span>
                  <span className={`badge ${full ? 'badge-muted' : 'badge-gold'}`}>
                    {full ? 'Mission complète' : `+${n.points} pts`}
                  </span>
                </div>
                <h2 className="mt-5 text-xl font-bold">
                  <Link href={`/app/besoins/${n.id}`} className="cible hover:underline">
                    {n.title}
                  </Link>
                </h2>
                <p className="mt-1 text-sm font-semibold text-[#14213d]">
                  {n.startsAt ? (
                    <time dateTime={n.startsAt.toISOString()}>
                      {formatCardDateTime(n.startsAt, now)}
                    </time>
                  ) : (
                    'Sans date fixe'
                  )}
                  {started && ' · en cours, prochaine date bientôt'}
                </p>
                <p className="mt-2 line-clamp-3 text-sm leading-6 text-slate-600">
                  {n.description}
                </p>
                <div className="mt-4 flex flex-wrap gap-2 text-xs font-medium text-slate-500">
                  <span className="badge-muted">
                    {n.commitments.length}/{n.slots} places
                  </span>
                  {n.recurrence !== 'NONE' && (
                    <span className="badge-muted">↻ {recurrenceLabels[n.recurrence]}</span>
                  )}
                  <span className="badge-muted">
                    ⌖ {n.city ?? 'À proximité'}
                    {n.community ? ` · ${n.community.name}` : ''}
                  </span>
                </div>
                <div className="mt-6 flex gap-3">
                  <form action={swipe.bind(null, n.id, 'LEFT', 'fil')} className="flex-1">
                    <button className="btn w-full border border-slate-200 text-slate-600 hover:bg-slate-50">
                      Passer
                    </button>
                  </form>
                  <form action={swipe.bind(null, n.id, 'RIGHT', 'fil')} className="flex-1">
                    <button className="btn-or w-full" disabled={full || started}>
                      {started ? 'Commencée' : full ? 'Complète' : 'J’aide !'}
                    </button>
                  </form>
                </div>
              </article>
            );
          })}
        </div>
      )}
      {hasMore && limit < FEED_MAX && (
        <div className="text-center">
          <Link href={`/app?n=${limit + FEED_PAGE}`} scroll={false} className="btn inline-block">
            Voir plus de missions
          </Link>
        </div>
      )}
    </div>
  );
}
