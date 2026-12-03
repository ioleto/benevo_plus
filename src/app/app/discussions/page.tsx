import Link from 'next/link';
import { prisma } from '@/lib/prisma';
import { requireUser } from '@/lib/session';
export default async function Discussions() {
  const u = await requireUser();
  const needs = await prisma.need.findMany({
    where: {
      OR: [
        { authorId: u.id },
        { commitments: { some: { userId: u.id } } },
        { messages: { some: { authorId: u.id } } },
      ],
    },
    include: { messages: { orderBy: { createdAt: 'desc' }, take: 1 } },
    orderBy: { updatedAt: 'desc' },
  });
  return (
    <div className="space-y-5">
      <h1 className="text-3xl font-bold">Mes discussions</h1>
      {needs.length === 0 ? (
        <div className="card">Aucune discussion accessible pour le moment.</div>
      ) : (
        needs.map((n) => (
          <Link className="card block hover:shadow-lg" href={`/app/besoins/${n.id}`} key={n.id}>
            <b>{n.title}</b>
            <p className="mt-1 text-sm text-black/60">
              {n.messages[0]?.content ?? 'Ouvrir la discussion'}
            </p>
          </Link>
        ))
      )}
    </div>
  );
}
