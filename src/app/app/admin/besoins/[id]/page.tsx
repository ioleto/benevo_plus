import Link from 'next/link';
import { notFound } from 'next/navigation';
import { requireAdmin } from '@/lib/admin';
import { prisma } from '@/lib/prisma';
import { formatCalendarDate, formatDate, formatDateTime } from '@/lib/dates';
export const dynamic = 'force-dynamic';
export default async function AdminNeedDetail({ params }: { params: Promise<{ id: string }> }) {
  await requireAdmin();
  const { id } = await params;
  const need = await prisma.need.findUnique({
    where: { id },
    include: {
      author: true,
      community: true,
      commitments: { include: { user: true } },
      messages: { include: { author: true }, orderBy: { createdAt: 'asc' } },
    },
  });
  if (!need) notFound();
  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <Link href="/app/admin/besoins" className="cible text-sm underline">
        ← Tous les besoins
      </Link>
      <article className="card">
        <div className="flex flex-wrap justify-between gap-3">
          <span className="rounded-full bg-[#fbf7ef] px-3 py-1 text-xs">{need.category}</span>
          <b>{need.status}</b>
        </div>
        <h1 className="mt-4 text-3xl font-bold">{need.title}</h1>
        <p className="mt-3 whitespace-pre-wrap">{need.description}</p>
        <dl className="mt-5 grid gap-3 text-sm sm:grid-cols-2">
          <div>
            <dt className="text-black/50">Auteur</dt>
            <dd>{need.author.name || need.author.email}</dd>
          </div>
          <div>
            <dt className="text-black/50">Communauté</dt>
            <dd>{need.community?.name || 'Public'}</dd>
          </div>
          <div>
            <dt className="text-black/50">Début</dt>
            <dd>{(need.startsAt && formatDateTime(need.startsAt)) || 'Non précisé'}</dd>
          </div>
          <div>
            <dt className="text-black/50">Participants</dt>
            <dd>
              {need.commitments.length}/{need.slots} (min. {need.minSlots || '—'})
            </dd>
          </div>
          <div>
            <dt className="text-black/50">Récurrence</dt>
            <dd>
              {need.recurrence}
              {need.recurrenceEnd ? ` jusqu’au ${formatCalendarDate(need.recurrenceEnd)}` : ''}
            </dd>
          </div>
          <div>
            <dt className="text-black/50">Créé le</dt>
            <dd>{formatDateTime(need.createdAt)}</dd>
          </div>
        </dl>
        <Link className="btn-or mt-5 inline-block" href={`/app/besoins/${need.id}#discussion`}>
          Ouvrir la discussion
        </Link>
        <Link className="btn mt-5 ml-2 inline-block" href={`/app/besoins/${need.id}/modifier`}>
          Modifier
        </Link>
      </article>
      <section className="card">
        <h2 className="text-xl font-bold">Participants</h2>
        <div className="mt-3 space-y-2">
          {need.commitments.length ? (
            need.commitments.map((c) => (
              <p key={c.id}>
                {c.user.name || c.user.email} · inscrit le {formatDate(c.createdAt)}
              </p>
            ))
          ) : (
            <p className="text-black/50">Aucun participant.</p>
          )}
        </div>
      </section>
      <section id="discussion" className="card scroll-mt-24">
        <h2 className="text-xl font-bold">Discussion ({need.messages.length})</h2>
        <div className="mt-4 space-y-3">
          {need.messages.length ? (
            need.messages.map((m) => (
              <div key={m.id} className="rounded-xl bg-[#fbf7ef] p-3">
                <b>{m.author.name || m.author.email}</b>
                <p className="text-sm">{m.content}</p>
                <time className="text-xs text-black/50">{formatDateTime(m.createdAt)}</time>
              </div>
            ))
          ) : (
            <p className="text-black/50">Aucun message.</p>
          )}
        </div>
      </section>
    </div>
  );
}
