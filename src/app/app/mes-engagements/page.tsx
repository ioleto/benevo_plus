import Link from 'next/link';
import { prisma } from '@/lib/prisma';
import { requireUser } from '@/lib/session';
import { withdraw } from '@/server/actions';
import { NEED_STATUS_LABELS, splitByDate } from '@/lib/agenda';
import { formatCardDateTime } from '@/lib/dates';

export default async function MesEngagements() {
  const u = await requireUser();
  const commitments = await prisma.commitment.findMany({
    where: { userId: u.id },
    include: { need: { include: { community: true } } },
    orderBy: { createdAt: 'desc' },
  });
  const now = new Date();
  const { upcoming, past } = splitByDate(commitments, (c) => c.need, now);

  const state = (c: (typeof commitments)[number]) => {
    if (c.completedAt) return 'Participation confirmée';
    if (c.need.status === 'CANCELLED' || c.need.status === 'REJECTED')
      return NEED_STATUS_LABELS[c.need.status];
    if (c.need.startsAt && c.need.startsAt <= now) return 'En attente de confirmation par l’auteur';
    return 'Inscription enregistrée';
  };
  const renderCommitment = (c: (typeof commitments)[number]) => (
    <article className="card flex justify-between gap-3" key={c.id}>
      <div className="min-w-0">
        <h3 className="font-bold">
          <Link href={`/app/besoins/${c.needId}`} className="cible hover:underline">
            {c.need.title}
          </Link>
        </h3>
        <p className="text-sm font-semibold text-[#14213d]">
          {c.need.startsAt ? (
            <time dateTime={c.need.startsAt.toISOString()}>
              {formatCardDateTime(c.need.startsAt, now)}
            </time>
          ) : (
            'Sans date fixe'
          )}
        </p>
        <p className="text-sm text-black/60">
          {c.need.community?.name || 'Besoin public'} · {state(c)}
        </p>
      </div>
      {!c.completedAt && (
        <form action={withdraw.bind(null, c.needId)} className="shrink-0">
          <button className="btn">Me désengager</button>
        </form>
      )}
    </article>
  );

  return (
    <div className="space-y-5">
      <h1 className="text-3xl font-bold">Mes engagements</h1>
      {commitments.length === 0 ? (
        <div className="card">Vous ne vous êtes engagé sur aucun besoin.</div>
      ) : (
        <>
          <section className="space-y-4" aria-labelledby="a-venir">
            <h2 id="a-venir" className="text-xl font-bold">
              À venir
            </h2>
            {upcoming.length === 0 ? (
              <p className="text-black/60">Aucun engagement à venir.</p>
            ) : (
              upcoming.map(renderCommitment)
            )}
          </section>
          {past.length > 0 && (
            <section className="space-y-4" aria-labelledby="passes">
              <h2 id="passes" className="text-xl font-bold">
                Passés
              </h2>
              {past.map(renderCommitment)}
            </section>
          )}
        </>
      )}
    </div>
  );
}
