import type { Metadata } from 'next';
import { pageTitle } from '@/lib/titles';

export const metadata: Metadata = { title: pageTitle('Administration · besoins') };

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
