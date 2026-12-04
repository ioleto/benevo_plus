import Link from 'next/link';
import { requireAdmin } from '@/lib/admin';
import { prisma } from '@/lib/prisma';
export const dynamic = 'force-dynamic';
export default async function AdminNeedsPage() {
  await requireAdmin();
  const needs = await prisma.need.findMany({
    orderBy: { updatedAt: 'desc' },
    include: {
      author: true,
      community: true,
      commitments: true,
      messages: { select: { id: true } },
    },
  });
  return (
    <div className="space-y-6">
      <Link href="/app/admin" className="cible text-sm underline">
        ← Centre d’administration
      </Link>
      <div>
        <h1 className="text-3xl font-bold">Besoins / missions</h1>
        <p className="mt-2 text-black/60">
          Vue globale de tous les statuts, communautés et discussions.
        </p>
      </div>
      <div className="space-y-3">
        {needs.map((need) => (
          <Link
            key={need.id}
            href={`/app/admin/besoins/${need.id}`}
            className="card block hover:shadow-lg"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-bold">{need.title}</h2>
              <span className="rounded-full bg-[#fbf7ef] px-3 py-1 text-xs font-semibold">
                {need.status}
              </span>
            </div>
            <p className="mt-2 text-sm text-black/60">
              {need.author.name || need.author.email || 'Auteur inconnu'} ·{' '}
              {need.community?.name || 'Public'} · {need.commitments.length}/{need.slots}{' '}
              participants · {need.messages.length} messages
            </p>
          </Link>
        ))}
      </div>
    </div>
  );
}
