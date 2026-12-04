import { auth } from '@/auth';
import { redirect } from 'next/navigation';
import { acceptTerms } from '@/server/actions';
import { noticeFrom } from '@/lib/messages';
import { Notice } from '@/components/Notice';
export default async function Bienvenue({
  searchParams,
}: {
  searchParams?: Promise<{ erreur?: string; ok?: string }>;
}) {
  const notice = noticeFrom(await searchParams);
  const session = await auth();
  if (!session?.user) redirect('/connexion');
  return (
    <div className="mx-auto max-w-xl">
      <div className="card">
        <p className="text-sm uppercase tracking-[.2em] text-[#c9a227]">Avant de commencer</p>
        <h1 className="mt-2 text-3xl font-bold">Bienvenue dans Bénévo+</h1>
        <p className="mt-3 text-black/70">Une plateforme locale pour s’entraider avec confiance.</p>
        <Notice notice={notice} />
        <form action={acceptTerms} className="mt-6 space-y-4">
          <label className="flex gap-3">
            <input required type="checkbox" name="terms" />
            <span>
              J’ai lu et j’accepte les{' '}
              <a className="underline" href="/cgu">
                CGU
              </a>
              .
            </span>
          </label>
          <label className="flex gap-3">
            <input type="checkbox" name="sensitive" />
            <span>
              J’accepte explicitement que mon appartenance à une communauté religieuse soit traitée
              pour les fonctions communautaires (facultatif).
            </span>
          </label>
          <button className="btn-or w-full">Continuer</button>
        </form>
      </div>
    </div>
  );
}
