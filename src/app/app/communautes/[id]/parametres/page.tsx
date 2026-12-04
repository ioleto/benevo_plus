import Link from 'next/link';
import { notFound } from 'next/navigation';
import { prisma } from '@/lib/prisma';
import { requireUser } from '@/lib/session';
import {
  approveMember,
  deleteCommunity,
  regenerateCommunityCode,
  removeMember,
  setMemberRole,
  updateCommunity,
} from '@/server/actions';
import CityAutocomplete from '@/components/CityAutocomplete';
import ConfirmSubmitButton from '@/components/ConfirmSubmitButton';
import { Field } from '@/components/Field';
import { noticeFrom } from '@/lib/messages';
import { Notice } from '@/components/Notice';
import { MEMBER_ROLE_LABELS } from '@/lib/roles';

export default async function CommunitySettings({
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
    include: { members: { include: { user: true }, orderBy: { joinedAt: 'asc' } } },
  });
  if (!community) notFound();
  const me = community.members.find((m) => m.userId === user.id);
  const canManage =
    user.role === 'ADMIN' || (me?.approved && (me.role === 'OWNER' || me.role === 'MANAGER'));
  if (!canManage) notFound();
  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div>
        <Link className="cible text-sm underline" href={`/app/communautes/${id}`}>
          ← Retour à la communauté
        </Link>
        <h1 className="mt-2 text-3xl font-bold">Paramètres de {community.name}</h1>
        <Notice notice={notice} />
      </div>
      <form action={updateCommunity.bind(null, id)} className="card space-y-4">
        <h2 className="text-xl font-bold">Informations et règles</h2>
        <Field label="Nom">
          <input
            name="name"
            required
            defaultValue={community.name}
            className="w-full rounded-xl border p-3"
          />
        </Field>
        <Field label="Description" hint="facultatif">
          <textarea
            name="description"
            defaultValue={community.description ?? ''}
            className="min-h-28 w-full rounded-xl border p-3"
          />
        </Field>
        <CityAutocomplete
          city={community.city ?? ''}
          latitude={community.latitude}
          longitude={community.longitude}
        />
        <Field label="Visibilité">
          <select
            name="visibility"
            defaultValue={community.visibility}
            className="w-full rounded-xl border p-3"
          >
            <option value="PUBLIC">Publique</option>
            <option value="PRIVATE">Privée</option>
          </select>
        </Field>
        <label className="flex gap-2">
          <input
            type="checkbox"
            name="accessCodeRequired"
            defaultChecked={community.accessCodeRequired}
          />{' '}
          Code d’accès requis
        </label>
        <label className="flex gap-2">
          <input
            type="checkbox"
            name="memberApprovalRequired"
            defaultChecked={community.memberApprovalRequired}
          />{' '}
          Valider les nouveaux membres
        </label>
        <p className="text-sm text-black/60">
          Les besoins publiés dans une communauté restent soumis à validation par un responsable.
        </p>
        <button className="btn-or">Enregistrer</button>
      </form>
      <section className="card space-y-3">
        <h2 className="text-xl font-bold">Membres ({community.members.length})</h2>
        {community.members.map((m) => (
          <div
            className="flex flex-wrap items-center justify-between gap-2 border-b border-black/10 py-2 last:border-0"
            key={m.id}
          >
            <span>
              {m.user.name || m.user.email || 'Membre'}{' '}
              <small className="text-black/60">
                · {MEMBER_ROLE_LABELS[m.role]}
                {!m.approved && ' · demande en attente'}
              </small>
            </span>
            {m.role !== 'OWNER' && (
              <div className="flex gap-2">
                {!m.approved && (
                  <form action={approveMember.bind(null, m.id)}>
                    <button className="btn text-xs">Approuver</button>
                  </form>
                )}
                <form
                  action={setMemberRole.bind(
                    null,
                    m.id,
                    m.role === 'MANAGER' ? 'MEMBER' : 'MANAGER',
                  )}
                >
                  <button className="btn text-xs">
                    {m.role === 'MANAGER' ? 'Retirer le rôle de responsable' : 'Nommer responsable'}
                  </button>
                </form>
                <form action={removeMember.bind(null, m.id)}>
                  <button className="btn text-xs text-red-700">Retirer</button>
                </form>
              </div>
            )}
          </div>
        ))}
      </section>
      <section className="card space-y-3">
        <h2 className="text-xl font-bold">Code d’invitation</h2>
        <code className="block rounded bg-black/5 p-3">{community.inviteCode}</code>
        <form action={regenerateCommunityCode.bind(null, id)}>
          <button className="btn">Régénérer le code</button>
        </form>
      </section>
      <section className="card border border-red-200 space-y-3">
        <h2 className="text-xl font-bold text-red-700">Zone de danger</h2>
        <p className="text-sm">La suppression est définitive et supprime les besoins associés.</p>
        <form action={deleteCommunity.bind(null, id)}>
          <ConfirmSubmitButton
            message="Supprimer définitivement cette communauté ?"
            className="btn border border-red-300 text-red-700"
          >
            Supprimer la communauté
          </ConfirmSubmitButton>
        </form>
      </section>
    </div>
  );
}
