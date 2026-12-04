import Link from 'next/link';
import { notFound } from 'next/navigation';
import { prisma } from '@/lib/prisma';
import { requireUser } from '@/lib/session';
import { formatCalendarDate, formatDateTime } from '@/lib/dates';
import { canCommitToNeed, canDiscussNeed, canEditNeed, canViewNeed } from '@/lib/access';
import { sendMessage, swipe } from '@/server/actions';
import { noticeFrom } from '@/lib/messages';
import { Notice } from '@/components/Notice';
const labels: Record<string, string> = {
  NONE: '',
  DAILY: 'Chaque jour',
  WEEKLY: 'Chaque semaine',
  BIWEEKLY: 'Toutes les deux semaines',
  MONTHLY: 'Chaque mois',
};
const statusLabels: Record<string, string> = {
  PENDING: 'En attente de validation',
  REJECTED: 'Refusée par la communauté',
  DONE: 'Mission terminée',
  CANCELLED: 'Mission annulée',
};
export default async function Mission({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams?: Promise<{ erreur?: string; ok?: string }>;
}) {
  const { id } = await params;
  const notice = noticeFrom(await searchParams);
  const user = await requireUser();
  const access = await prisma.need.findUnique({
    where: { id },
    select: { id: true, status: true, authorId: true, communityId: true },
  });
  if (!access || !(await canViewNeed(user, access))) notFound();
  const allowed = await canDiscussNeed(user, access);
  const editable = await canEditNeed(user, access);
  if (access.authorId !== user.id)
    await prisma.need.update({ where: { id }, data: { viewCount: { increment: 1 } } });
  const n = await prisma.need.findUnique({
    where: { id },
    include: {
      author: true,
      community: true,
      commitments: { include: { user: true } },
    },
  });
  if (!n) notFound();
  // Les messages ne sont chargés que pour les personnes autorisées à les lire.
  const messages = allowed
    ? await prisma.message.findMany({
        where: { needId: id },
        include: { author: true },
        orderBy: { createdAt: 'asc' },
      })
    : [];
  const alreadyCommitted = n.commitments.some((c) => c.userId === user.id);
  const canCommit = !alreadyCommitted && (await canCommitToNeed(user, access));
  const full = n.commitments.length >= n.slots;
  const past = n.startsAt !== null && n.startsAt <= new Date();
  return (
    <div className="mx-auto max-w-2xl space-y-5">
      <Link href="/app" className="cible text-sm underline">
        ← Retour
      </Link>
      <Notice notice={notice} />
      <article className="card">
        <div className="flex justify-between">
          <span className="rounded-full bg-[#fbf7ef] px-3 py-1 text-xs">{n.category}</span>
          {n.status !== 'PUBLISHED' ? (
            <b className="text-black/60">{statusLabels[n.status] ?? n.status}</b>
          ) : past ? (
            <b className="text-black/60">Date dépassée</b>
          ) : (
            full && <b className="text-red-700">Mission complète</b>
          )}
        </div>
        <h1 className="mt-4 text-3xl font-bold">{n.title}</h1>
        <p className="mt-3 font-semibold">
          {n.startsAt ? (
            <time dateTime={n.startsAt.toISOString()}>Le {formatDateTime(n.startsAt, 'long')}</time>
          ) : (
            'Date à convenir'
          )}
        </p>
        <p className="mt-3 whitespace-pre-wrap">{n.description}</p>
        <p className="mt-4 text-sm text-black/60">
          {n.commitments.length}/{n.slots} inscrits{n.minSlots ? `, minimum ${n.minSlots}` : ''} ·{' '}
          {n.city ?? 'À proximité'} · +{n.points} pts
        </p>
        {n.recurrence !== 'NONE' && (
          <p className="text-sm text-or-texte">
            {labels[n.recurrence]}
            {n.recurrenceEnd ? ` jusqu’au ${formatCalendarDate(n.recurrenceEnd)}` : ''}
          </p>
        )}{' '}
        {editable && (
          <Link href={`/app/besoins/${n.id}/modifier`} className="btn mt-5 inline-block">
            Modifier
          </Link>
        )}
        {!full && canCommit && (
          <form action={swipe.bind(null, n.id, 'RIGHT', 'fiche')} className="mt-5">
            <button className="btn-or">J’aide !</button>
          </form>
        )}
      </article>
      {allowed && (
        <section id="discussion" className="card scroll-mt-24">
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-xl font-bold">Discussion</h2>
            <Link href="#discussion" className="cible text-sm underline">
              Accéder à la discussion
            </Link>
          </div>
          <div className="mt-4 space-y-3">
            {messages.length === 0 ? (
              <p className="text-sm text-black/60">Aucun message pour le moment.</p>
            ) : (
              messages.map((m) => (
                <div key={m.id} className="rounded-xl bg-[#fbf7ef] p-3">
                  <b>{m.author.name ?? 'Bénévole'}</b>
                  <p className="text-sm">{m.content}</p>
                </div>
              ))
            )}
          </div>
          <form action={sendMessage.bind(null, n.id)} className="mt-4 flex gap-2">
            <label htmlFor="message" className="sr-only">
              Votre message
            </label>
            <input
              id="message"
              name="content"
              maxLength={2000}
              required
              placeholder="Votre message…"
              className="min-w-0 flex-1 rounded-xl border p-3"
            />
            <button className="btn-primary">Envoyer</button>
          </form>
        </section>
      )}
    </div>
  );
}
