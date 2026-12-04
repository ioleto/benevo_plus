import { prisma } from '@/lib/prisma';
import { requireUser } from '@/lib/session';
export default async function Classement() {
  await requireUser();
  const users = await prisma.user.findMany({
    where: { showOnLeaderboard: true },
    orderBy: { points: 'desc' },
    take: 50,
    select: { name: true, points: true },
  });
  return (
    <div className="mx-auto max-w-xl">
      <h1 className="text-3xl font-bold">Classement</h1>
      <div className="card mt-5 space-y-3">
        {users.map((u, i) => (
          <div
            className="flex justify-between border-b border-black/10 pb-3"
            key={`${u.name}-${i}`}
          >
            <span>
              #{i + 1} · {u.name ?? 'Bénévole'}
            </span>
            <b>{u.points} pts</b>
          </div>
        ))}
      </div>
    </div>
  );
}
