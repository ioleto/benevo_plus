import { prisma } from '@/lib/prisma';
import { requireUser } from '@/lib/session';
import { withdraw } from '@/server/actions';
export default async function MesEngagements() {
  const u = await requireUser();
  const commitments = await prisma.commitment.findMany({
    where: { userId: u.id },
    include: { need: { include: { community: true } } },
    orderBy: { createdAt: 'desc' },
  });
  return (
    <div className="space-y-5">
      <h1 className="text-3xl font-bold">Mes engagements</h1>
      {commitments.length === 0 ? (
        <div className="card">Vous ne vous êtes engagé sur aucun besoin.</div>
      ) : (
        commitments.map((c) => (
          <article className="card flex justify-between gap-3" key={c.id}>
            <div>
              <h2 className="font-bold">{c.need.title}</h2>
              <p className="text-sm text-black/60">
                {c.need.community?.name || 'Besoin public'} ·{' '}
                {c.completedAt ? 'Terminé' : 'En cours'}
              </p>
            </div>
            {!c.completedAt && (
              <form action={withdraw.bind(null, c.needId)}>
                <button className="btn">Me désengager</button>
              </form>
            )}
          </article>
        ))
      )}
    </div>
  );
}
