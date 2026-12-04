import Link from 'next/link';
import { prisma } from '@/lib/prisma';
import { requireUser } from '@/lib/session';
import { CloseNeedButton } from '@/components/CloseNeedButton';
import { NeedParticipants } from '@/components/NeedParticipants';
import { NEED_STATUS_LABELS, RECURRENCE_LABELS, splitByDate } from '@/lib/agenda';
import { formatCardDateTime } from '@/lib/dates';
import { noticeFrom } from '@/lib/messages';
import { Notice } from '@/components/Notice';
export default async function MesBesoins({
  searchParams,
}: {
  searchParams?: Promise<{ erreur?: string; ok?: string }>;
}) {
  const notice = noticeFrom(await searchParams);
  const u = await requireUser();
  const needs = await prisma.need.findMany({
    where: { authorId: u.id },
    include: {
      community: true,
      commitments: {
        include: {
          user: { select: { id: true, name: true, firstName: true, lastName: true, image: true } },
        },
      },
    },
    orderBy: { createdAt: 'desc' },
  });
  const now = new Date();
  const { upcoming, past } = splitByDate(needs, (n) => n, now);
  const renderNeed = (n: (typeof needs)[number]) => (
    <article className="card" key={n.id}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="text-xl font-bold">
            <Link href={`/app/besoins/${n.id}`} className="cible hover:underline">
              {n.title}
            </Link>
          </h3>
          <p className="text-sm font-semibold text-[#14213d]">
            {n.startsAt ? (
              <time dateTime={n.startsAt.toISOString()}>{formatCardDateTime(n.startsAt, now)}</time>
            ) : (
              'Sans date fixe'
            )}
          </p>
          <p className="text-sm text-black/60">
            {NEED_STATUS_LABELS[n.status]} {n.community ? `· ${n.community.name}` : ''}
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          <Link
            href={`/app/besoins/${n.id}/modifier`}
            className="cible-icone rounded-xl text-black/65 hover:bg-black/5"
            aria-label="Modifier le besoin"
            title="Modifier le besoin"
          >
            <svg
              aria-hidden
              viewBox="0 0 24 24"
              className="h-5 w-5"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
            >
              <path d="m4 16-.8 4.8L8 20l11.5-11.5a2.1 2.1 0 0 0-3-3L5 17zM14.5 6.5l3 3" />
            </svg>
          </Link>
          {n.status !== 'DONE' && <CloseNeedButton needId={n.id} />}
        </div>
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
        <NeedParticipants participants={n.commitments.map((c) => c.user)} slots={n.slots} />
        <span className="inline-flex items-center gap-1 text-black/60">
          <svg
            aria-hidden
            viewBox="0 0 24 24"
            className="h-4 w-4"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
          >
            <path d="M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6S2 12 2 12Z" />
            <circle cx="12" cy="12" r="2.5" />
          </svg>
          {n.viewCount}
        </span>
        <span>
          {n.minSlots ? `min ${n.minSlots} · ` : ''}
          {RECURRENCE_LABELS[n.recurrence]}
        </span>
      </div>
    </article>
  );
  return (
    <div className="space-y-5">
      <h1 className="text-3xl font-bold">Mes besoins</h1>
      <Notice notice={notice} />
      {needs.length === 0 ? (
        <div className="card">Vous n’avez encore publié aucun besoin.</div>
      ) : (
        <>
          <section className="space-y-4" aria-labelledby="a-venir">
            <h2 id="a-venir" className="text-xl font-bold">
              À venir
            </h2>
            {upcoming.length === 0 ? (
              <p className="text-black/60">Aucun besoin à venir.</p>
            ) : (
              upcoming.map(renderNeed)
            )}
          </section>
          {past.length > 0 && (
            <section className="space-y-4" aria-labelledby="passes">
              <h2 id="passes" className="text-xl font-bold">
                Passés
              </h2>
              {past.map(renderNeed)}
            </section>
          )}
        </>
      )}
    </div>
  );
}
