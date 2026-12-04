import { createNeed } from '@/server/actions';
import { prisma } from '@/lib/prisma';
import { requireUser } from '@/lib/session';
import { CATEGORIES, needFormErrorMessage } from '@/lib/validation';
import { FormError } from '@/components/FormError';
import { PointsSelect } from '@/components/PointsSelect';
export default async function NouveauBesoin({
  searchParams,
}: {
  searchParams?: Promise<{ erreur?: string; detail?: string }>;
}) {
  const u = await requireUser();
  const error = needFormErrorMessage((await searchParams) ?? {});
  const ms = await prisma.membership.findMany({
    where: { userId: u.id, approved: true },
    include: { community: true },
  });
  return (
    <div className="mx-auto max-w-2xl">
      <h1 className="text-3xl font-bold">Publier un besoin</h1>
      <p className="mt-2 text-black/60">
        Les besoins communautaires d’un membre sont soumis à validation.
      </p>
      <FormError message={error} />
      <form action={createNeed} className="card mt-6 space-y-4">
        <input
          name="title"
          required
          placeholder="Titre du besoin"
          className="w-full rounded-xl border p-3"
        />
        <textarea
          name="description"
          required
          placeholder="Décrivez ce qui est nécessaire…"
          className="min-h-32 w-full rounded-xl border p-3"
        />
        <div className="grid gap-4 sm:grid-cols-2">
          <select name="category" className="rounded-xl border p-3">
            {CATEGORIES.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
          <input name="city" placeholder="Ville" className="rounded-xl border p-3" />
          <input name="startsAt" type="datetime-local" className="rounded-xl border p-3" />
          <input
            name="slots"
            type="number"
            min="1"
            defaultValue="1"
            className="rounded-xl border p-3"
            placeholder="Maximum"
          />
          <input
            name="minSlots"
            type="number"
            min="1"
            className="rounded-xl border p-3"
            placeholder="Minimum (optionnel)"
          />
          <PointsSelect />
          <select name="recurrence" className="rounded-xl border p-3">
            <option value="NONE">Pas de récurrence</option>
            <option value="DAILY">Chaque jour</option>
            <option value="WEEKLY">Chaque semaine</option>
            <option value="BIWEEKLY">Toutes les deux semaines</option>
            <option value="MONTHLY">Chaque mois</option>
          </select>
          <input
            name="recurrenceEnd"
            type="date"
            className="rounded-xl border p-3"
            aria-label="Fin de la récurrence"
          />
        </div>
        <select name="communityId" className="w-full rounded-xl border p-3">
          <option value="">Besoin public</option>
          {ms.map((m) => (
            <option key={m.communityId} value={m.communityId}>
              {m.community.name}
            </option>
          ))}
        </select>
        <button className="btn-or">Publier le besoin</button>
      </form>
    </div>
  );
}
