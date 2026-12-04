import Link from 'next/link';
import { notFound } from 'next/navigation';
import { prisma } from '@/lib/prisma';
import { requireUser } from '@/lib/session';
import { joinPublicCommunity, leaveCommunity, reviewNeed } from '@/server/actions';
import { noticeFrom } from '@/lib/messages';
import { Notice } from '@/components/Notice';

export default async function CommunityPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams?: Promise<{ erreur?: string; ok?: string }>;
}) {
  const { id } = await params;
  const notice = noticeFrom(await searchParams);
  const user = await requireUser();
  const community = await prisma.community.findUnique({
    where: { id },
    include: {
      members: { where: { userId: user.id } },
      _count: { select: { members: { where: { approved: true } } } },
    },
  });
  if (!community) notFound();
  const membership = community.members[0] ?? null;
  const isAdmin = user.role === 'ADMIN';
  // Une communauté privée n'existe pas pour qui n'en est pas membre.
  if (community.visibility === 'PRIVATE' && !membership && !isAdmin) notFound();

  const isApproved = Boolean(membership?.approved) || isAdmin;
  const isManager =
    isAdmin ||
    (Boolean(membership?.approved) &&
      (membership?.role === 'OWNER' || membership?.role === 'MANAGER'));

  const [needs, pendingNeeds] = await Promise.all([
    isApproved || community.visibility === 'PUBLIC'
      ? prisma.need.findMany({
          where: { communityId: id, status: 'PUBLISHED' },
          include: { _count: { select: { commitments: true } } },
          orderBy: { createdAt: 'desc' },
          take: 30,
        })
      : Promise.resolve([]),
    isManager
      ? prisma.need.findMany({
          where: { communityId: id, status: 'PENDING' },
          include: { author: true },
          orderBy: { createdAt: 'asc' },
        })
      : Promise.resolve([]),
  ]);

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <div className="flex items-start justify-between gap-4">
        <div>
          <p className="text-sm uppercase tracking-[.2em] text-or-texte">Communauté</p>
          <h1 className="text-3xl font-bold">{community.name}</h1>
          <Notice notice={notice} />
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
        <p className="mt-3 text-sm text-black/60">
          {community.city || 'Lieu non précisé'} ·{' '}
          {community.visibility === 'PRIVATE' ? 'Privée' : 'Publique'} · {community._count.members}{' '}
          membre{community._count.members > 1 ? 's' : ''}
        </p>

        {!membership && !isAdmin && community.accessCodeRequired && (
          <p className="mt-4 text-sm text-black/70">
            Pour rejoindre cette communauté, demandez le code d’invitation à un responsable.
          </p>
        )}
        {!membership && !isAdmin && !community.accessCodeRequired && (
          <form action={joinPublicCommunity.bind(null, id)} className="mt-4">
            <button className="btn-or">
              {community.memberApprovalRequired ? 'Demander à rejoindre' : 'Rejoindre'}
            </button>
          </form>
        )}
        {membership && !membership.approved && (
          <div className="mt-4 flex flex-wrap items-center gap-3">
            <p className="text-sm font-semibold text-or-texte">
              Votre demande d’adhésion est en attente de validation.
            </p>
            <form action={leaveCommunity.bind(null, id)}>
              <button className="cible text-sm underline">Annuler la demande</button>
            </form>
          </div>
        )}
        {membership?.approved && membership.role !== 'OWNER' && (
          <form action={leaveCommunity.bind(null, id)} className="mt-4">
            <button className="cible text-sm text-black/60 underline">Quitter la communauté</button>
          </form>
        )}
      </div>

      {isManager && pendingNeeds.length > 0 && (
        <section className="card space-y-3">
          <h2 className="text-xl font-bold">Besoins à valider ({pendingNeeds.length})</h2>
          {pendingNeeds.map((need) => (
            <div key={need.id} className="rounded-xl bg-[#fbf7ef] p-3">
              <Link href={`/app/besoins/${need.id}`} className="cible font-bold underline">
                {need.title}
              </Link>
              <p className="text-sm text-black/60">
                Proposé par {need.author.name ?? 'un membre'} · {need.category}
              </p>
              <div className="mt-2 flex gap-2">
                <form action={reviewNeed.bind(null, need.id, true)}>
                  <button className="btn-primary">Publier</button>
                </form>
                <form action={reviewNeed.bind(null, need.id, false)}>
                  <button className="btn border border-slate-200">Refuser</button>
                </form>
              </div>
            </div>
          ))}
        </section>
      )}

      <section className="space-y-3">
        <h2 className="text-xl font-bold">Missions en cours</h2>
        {needs.length === 0 ? (
          <div className="card text-sm text-black/60">Aucune mission publiée pour le moment.</div>
        ) : (
          needs.map((need) => (
            <Link
              key={need.id}
              href={`/app/besoins/${need.id}`}
              className="card block hover:shadow-lg"
            >
              <b>{need.title}</b>
              <p className="mt-1 text-sm text-black/60">
                {need.category} · {need._count.commitments}/{need.slots} places
              </p>
            </Link>
          ))
        )}
      </section>
    </div>
  );
}
