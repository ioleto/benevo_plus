import Link from 'next/link';
import { requireAdmin } from '@/lib/admin';
import { setUserSuspended } from '@/app/app/admin/actions';
import { prisma } from '@/lib/prisma';
import { formatDate } from '@/lib/dates';
export const dynamic = 'force-dynamic';
export default async function AdminUsersPage() {
  const admin = await requireAdmin();
  const users = await prisma.user.findMany({
    orderBy: { createdAt: 'desc' },
    include: {
      memberships: { include: { community: true } },
      commitments: true,
      needsCreated: true,
    },
  });
  return (
    <div className="space-y-6">
      <Link href="/app/admin" className="cible text-sm underline">
        ← Centre d’administration
      </Link>
      <div>
        <h1 className="text-3xl font-bold">Utilisateurs</h1>
        <p className="mt-2 text-black/60">Tous les comptes et leur activité dans Bénévo+.</p>
      </div>
      <div className="overflow-x-auto card p-0">
        <table className="w-full min-w-[760px] text-left text-sm">
          <thead>
            <tr className="border-b bg-[#fbf7ef]">
              <th className="p-4">Utilisateur</th>
              <th className="p-4">Créé le</th>
              <th className="p-4">Communautés</th>
              <th className="p-4">Missions</th>
              <th className="p-4">Statut</th>
              <th className="p-4">Action</th>
            </tr>
          </thead>
          <tbody>
            {users.map((user) => (
              <tr key={user.id} className="border-b last:border-0">
                <td className="p-4">
                  <div className="font-semibold">{user.name || 'Sans nom'}</div>
                  <div className="text-black/60">{user.email || 'E-mail absent'}</div>
                </td>
                <td className="p-4">{formatDate(user.createdAt)}</td>
                <td className="p-4">
                  {user.memberships.map((m) => m.community.name).join(', ') || '—'}
                </td>
                <td className="p-4">
                  {user.needsCreated.length} publiées · {user.commitments.length} participations
                </td>
                <td className="p-4">
                  {user.suspended ? 'Suspendu' : 'Actif'}
                  {user.role === 'ADMIN' ? ' · Admin' : ''}
                </td>
                <td className="p-4">
                  {user.id === admin.id ? (
                    <span className="text-black/60">Vous</span>
                  ) : (
                    <form action={setUserSuspended}>
                      <input type="hidden" name="id" value={user.id} />
                      <input type="hidden" name="suspended" value={String(!user.suspended)} />
                      <button className="btn border border-slate-200">
                        {user.suspended ? 'Réactiver' : 'Suspendre'}
                      </button>
                    </form>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
