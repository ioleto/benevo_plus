'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { TABS, activeTab } from '@/lib/navigation';

/** Tracés des icônes (24×24, trait), dans l'ordre des onglets. */
const ICONS: Record<string, string> = {
  fil: 'M4 6h16M4 12h16M4 18h10',
  engagements: 'M12 21s-7-4.5-9-9a5 5 0 0 1 9-3 5 5 0 0 1 9 3c-2 4.5-9 9-9 9z',
  publier: 'M12 5v14M5 12h14',
  discussions: 'M4 5h16v11H8l-4 4z',
  profil: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zm-7 9a7 7 0 0 1 14 0',
};

/** Barre d'onglets fixée en bas de l'écran, sur mobile et tablette (cachée sur grand écran). */
export default function TabBar() {
  const active = activeTab(usePathname() ?? '');
  return (
    <nav
      aria-label="Navigation principale"
      data-tabbar
      className="fixed inset-x-0 bottom-0 z-30 border-t border-slate-200 bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur lg:hidden"
    >
      <ul className="mx-auto grid max-w-xl grid-cols-5">
        {TABS.map((tab) => {
          const current = tab.id === active;
          return (
            <li key={tab.id}>
              <Link
                href={tab.href}
                aria-current={current ? 'page' : undefined}
                className={`flex h-16 flex-col items-center justify-center gap-0.5 px-1 py-1.5 text-[11px] font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#c9a227] ${
                  current ? 'text-[#14213d]' : 'text-slate-600'
                }`}
              >
                <span
                  className={`grid h-7 w-12 place-items-center rounded-full ${
                    tab.id === 'publier'
                      ? 'bg-[#c9a227] text-[#14213d]'
                      : current
                        ? 'bg-[#fbf7ef]'
                        : ''
                  }`}
                >
                  <svg
                    aria-hidden
                    viewBox="0 0 24 24"
                    className="h-5 w-5"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth={current || tab.id === 'publier' ? 2.4 : 1.8}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <path d={ICONS[tab.id]} />
                  </svg>
                </span>
                {tab.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
