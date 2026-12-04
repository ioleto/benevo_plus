import type { Metadata, Viewport } from 'next';
import Link from 'next/link';
import { auth } from '@/auth';
import './globals.css';
import ServiceWorkerRegistration from '@/components/ServiceWorkerRegistration';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = {
  title: { default: 'Bénévo+', template: '%s · Bénévo+' },
  description: "Bénévo+ relie les personnes qui ont besoin d'un coup de main et les bénévoles.",
  manifest: '/manifest.webmanifest',
  applicationName: 'Bénévo+',
  appleWebApp: { capable: true, title: 'Bénévo+', statusBarStyle: 'default' },
  icons: { icon: '/icon.svg', apple: '/icon.svg' },
};
export const viewport: Viewport = { themeColor: '#14213d', width: 'device-width', initialScale: 1 };

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const session = await auth();
  const user = session?.user;

  return (
    <html lang="fr">
      <body className="flex min-h-dvh flex-col antialiased">
        <ServiceWorkerRegistration />
        {!user && (
          <header className="border-b border-slate-200 bg-white">
            <nav className="mx-auto flex max-w-5xl items-center justify-between px-4 py-3">
              <Link href="/" aria-label="Bénévo+" className="cible">
                <span className="flex items-center gap-2">
                  <img src="/icon.svg" alt="" className="h-9 w-9" />
                  <span>
                    Bénévo<span className="text-[#c9a227]">+</span>
                  </span>
                </span>
              </Link>
              <Link
                href="/connexion"
                className="cible text-sm text-[#14213d] underline-offset-4 hover:underline"
              >
                Se connecter
              </Link>
            </nav>
          </header>
        )}
        {/* Repère « main » : fourni par chaque page publique, ou par le layout de /app (un seul par page). */}
        <div className="mx-auto w-full max-w-5xl flex-1 px-4 py-6">{children}</div>
        <footer className="border-t border-black/10 py-4 text-center text-xs text-black/60">
          <div className="flex flex-wrap justify-center gap-x-4">
            <Link href="/mentions-legales" className="cible">
              Mentions légales
            </Link>
            <Link href="/cgu" className="cible">
              CGU
            </Link>
            <Link href="/confidentialite" className="cible">
              Confidentialité
            </Link>
            <Link href="/cookies" className="cible">
              Cookies
            </Link>
          </div>
          <p className="mt-2">© {new Date().getFullYear()} Bénévo+ · édité par Ioleto</p>
        </footer>
      </body>
    </html>
  );
}
