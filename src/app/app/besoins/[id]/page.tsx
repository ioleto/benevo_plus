import Link from 'next/link';
import { notFound } from 'next/navigation';
import { prisma } from '@/lib/prisma';
import { requireUser } from '@/lib/session';
import { sendMessage, swipe } from '@/server/actions';
const labels: Record<string, string> = {
  NONE: '',
  DAILY: 'Chaque jour',
  WEEKLY: 'Chaque semaine',
  BIWEEKLY: 'Toutes les deux semaines',
  MONTHLY: 'Chaque mois',
};
export default async function Mission({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await requireUser();
  const existing = await prisma.need.findUnique({ where: { id }, select: { authorId: true } });
  if (existing && existing.authorId !== user.id)
    await prisma.need.update({ where: { id }, data: { viewCount: { increment: 1 } } });
  const n = await prisma.need.findUnique({
    where: { id },
    include: {
      author: true,
      community: true,
      commitments: { include: { user: true } },
      messages: { include: { author: true }, orderBy: { createdAt: 'asc' } },
    },
  });
  if (!n) notFound();
  const allowed =
    n.authorId === user.id ||
    n.commitments.some((c) => c.userId === user.id) ||
    user.role === 'ADMIN';
  const full = n.commitments.length >= n.slots;
  return (
    <div className="mx-auto max-w-2xl space-y-5">
      <Link href="/app" className="text-sm underline">
        ← Retour
      </Link>
      <article className="card">
        <div className="flex justify-between">
          <span className="rounded-full bg-[#fbf7ef] px-3 py-1 text-xs">{n.category}</span>
          {full && <b className="text-red-700">Mission complète</b>}
        </div>
        <h1 className="mt-4 text-3xl font-bold">{n.title}</h1>
        <p className="mt-3 whitespace-pre-wrap">{n.description}</p>
        <p className="mt-4 text-sm text-black/60">
          {n.commitments.length}/{n.slots} inscrits{n.minSlots ? `, minimum ${n.minSlots}` : ''} ·{' '}
          {n.city ?? 'À proximité'}
        </p>
        {n.recurrence !== 'NONE' && (
          <p className="text-sm text-[#c9a227]">
            {labels[n.recurrence]}
            {n.recurrenceEnd ? ` jusqu’au ${n.recurrenceEnd.toLocaleDateString('fr-FR')}` : ''}
          </p>
        )}{' '}
        {!full && n.authorId !== user.id && (
          <form action={swipe.bind(null, n.id, 'RIGHT')} className="mt-5">
            <button className="btn-or">J’aide !</button>
          </form>
        )}
      </article>
      {allowed && (
        <section id="discussion" className="card scroll-mt-24">
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-xl font-bold">Discussion</h2>
            <Link href="#discussion" className="text-sm underline">
              Accéder à la discussion
            </Link>
          </div>
          <div className="mt-4 space-y-3">
            {n.messages.length === 0 ? (
              <p className="text-sm text-black/50">Aucun message pour le moment.</p>
            ) : (
              n.messages.map((m) => (
                <div key={m.id} className="rounded-xl bg-[#fbf7ef] p-3">
                  <b>{m.author.name ?? 'Bénévole'}</b>
                  <p className="text-sm">{m.content}</p>
                </div>
              ))
            )}
          </div>
          <form action={sendMessage.bind(null, n.id)} className="mt-4 flex gap-2">
            <input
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
