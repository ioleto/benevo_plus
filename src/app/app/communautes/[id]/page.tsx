import Link from 'next/link';
import { notFound } from 'next/navigation';
import { prisma } from '@/lib/prisma';
import { requireUser } from '@/lib/session';
export default async function CommunityPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await requireUser();
  const community = await prisma.community.findUnique({
    where: { id },
    include: { members: { where: { userId: user.id } } },
  });
  if (!community || !community.members[0]) notFound();
  const isManager =
    community.members[0].role === 'OWNER' ||
    community.members[0].role === 'MANAGER' ||
    user.role === 'ADMIN';
  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <div className="flex items-start justify-between gap-4">
        <div>
          <p className="text-sm uppercase tracking-[.2em] text-[#c9a227]">Communauté</p>
          <h1 className="text-3xl font-bold">{community.name}</h1>
        </div>
        {isManager && (
          <Link className="btn" href={`/app/communautes/${id}/parametres`}>
            Paramètres
          </Link>
        )}
      </div>
      <div className="card">
        <p className="text-black/70">
          {community.description || 'Aucune description pour le moment.'}
        </p>
        <p className="mt-3 text-sm text-black/50">
          {community.city || 'Lieu non précisé'} ·{' '}
          {community.visibility === 'PRIVATE' ? 'Privée' : 'Publique'}
        </p>
      </div>
    </div>
  );
}
