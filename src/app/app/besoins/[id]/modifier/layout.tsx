import type { Metadata } from 'next';
import { pageTitle } from '@/lib/titles';

export const metadata: Metadata = { title: pageTitle('Modifier le besoin') };

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
