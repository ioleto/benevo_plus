import type { Metadata } from 'next';
import Link from 'next/link';

export const metadata: Metadata = { title: 'Page introuvable' };

export default function NotFound() {
  return (
    <main className="mx-auto max-w-md py-12 text-center">
      <h1 className="text-3xl font-bold">Page introuvable</h1>
      <p className="mt-3 text-black/70">
        Cette page n’existe pas, ou vous n’avez pas accès à son contenu.
      </p>
      <Link href="/app" className="btn-primary mt-6 inline-block">
        Retour au fil
      </Link>
    </main>
  );
}
