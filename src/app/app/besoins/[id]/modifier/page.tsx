import Link from 'next/link';
import { notFound } from 'next/navigation';
import { prisma } from '@/lib/prisma';
import { requireUser } from '@/lib/session';
import { updateNeed } from '@/server/actions';
import { CATEGORIES, needFormErrorMessage } from '@/lib/validation';
import { FormError } from '@/components/FormError';
import { canEditNeed, needsReviewAfterEdit } from '@/lib/access';
import { PointsSelect } from '@/components/PointsSelect';
import { toDateTimeInput } from '@/lib/dates';
import { Field } from '@/components/Field';
export default async function ModifierBesoin({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams?: Promise<{ erreur?: string; detail?: string }>;
}) {
  const user = await requireUser();
  const { id } = await params;
  const error = needFormErrorMessage((await searchParams) ?? {});
  const need = await prisma.need.findUnique({
    where: { id },
    include: { author: { select: { name: true } } },
  });
  if (!need || !(await canEditNeed(user, need))) notFound();
  const isAuthor = need.authorId === user.id;
  const willNeedReview = await needsReviewAfterEdit(user, need);
  return (
    <div className="mx-auto max-w-2xl">
      <Link
        href={isAuthor ? '/app/mes-besoins' : `/app/besoins/${need.id}`}
        className="cible text-sm underline"
      >
        {isAuthor ? '← Mes besoins' : '← Retour au besoin'}
      </Link>
      <h1 className="mt-4 text-3xl font-bold">Modifier le besoin</h1>
      <FormError message={error} />
      {!isAuthor && (
        <p className="mt-3 rounded-xl bg-[#fbf7ef] p-3 text-sm">
          Vous modifiez le besoin de {need.author.name ?? 'un membre'} : il en sera informé par
          e-mail.
        </p>
      )}
      {willNeedReview && (
        <p className="mt-3 rounded-xl bg-[#fbf7ef] p-3 text-sm">
          {need.status === 'REJECTED'
            ? 'Ce besoin a été refusé : après modification, il sera de nouveau soumis à la validation des responsables de la communauté.'
            : 'Ce besoin est publié dans une communauté : après modification, il sera de nouveau soumis à la validation de ses responsables et masqué du fil en attendant.'}
        </p>
      )}
      <form action={updateNeed.bind(null, need.id)} className="card mt-6 space-y-4">
        <Field label="Titre">
          <input
            name="title"
            required
            defaultValue={need.title}
            className="w-full rounded-xl border p-3"
          />
        </Field>
        <Field label="Description">
          <textarea
            name="description"
            required
            defaultValue={need.description}
            className="min-h-32 w-full rounded-xl border p-3"
          />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Catégorie">
            <select name="category" defaultValue={need.category} className="rounded-xl border p-3">
              {CATEGORIES.map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
          </Field>
          <Field label="Ville" hint="facultatif">
            <input name="city" defaultValue={need.city ?? ''} className="rounded-xl border p-3" />
          </Field>
          <Field label="Date et heure de début" hint="facultatif">
            <input
              name="startsAt"
              type="datetime-local"
              defaultValue={toDateTimeInput(need.startsAt)}
              className="rounded-xl border p-3"
            />
          </Field>
          <Field label="Nombre de places">
            <input
              name="slots"
              type="number"
              min="1"
              defaultValue={need.slots}
              className="rounded-xl border p-3"
            />
          </Field>
          <Field label="Minimum de participants" hint="facultatif">
            <input
              name="minSlots"
              type="number"
              min="1"
              defaultValue={need.minSlots ?? ''}
              className="rounded-xl border p-3"
            />
          </Field>
          <PointsSelect defaultValue={need.points} />
          <Field label="Récurrence">
            <select
              name="recurrence"
              defaultValue={need.recurrence}
              className="rounded-xl border p-3"
            >
              <option value="NONE">Pas de récurrence</option>
              <option value="DAILY">Chaque jour</option>
              <option value="WEEKLY">Chaque semaine</option>
              <option value="BIWEEKLY">Toutes les deux semaines</option>
              <option value="MONTHLY">Chaque mois</option>
            </select>
          </Field>
          <Field label="Fin de la récurrence" hint="facultatif">
            <input
              name="recurrenceEnd"
              type="date"
              defaultValue={need.recurrenceEnd?.toISOString().slice(0, 10) ?? ''}
              className="rounded-xl border p-3"
            />
          </Field>
        </div>
        <button className="btn-or">Enregistrer</button>
      </form>
    </div>
  );
}
