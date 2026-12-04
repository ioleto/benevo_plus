import type { Metadata } from 'next';
import { pageTitle } from '@/lib/titles';
import { prisma } from '@/lib/prisma';
import { requireUser } from '@/lib/session';

/**
 * Titre de l'onglet : le nom de la communauté. Une communauté privée n'existe pas pour qui
 * n'en est pas membre (même règle que la page).
 */
export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  const user = await requireUser();
  const community = await prisma.community.findUnique({
    where: { id },
    select: { name: true, visibility: true, members: { where: { userId: user.id } } },
  });
  const visible =
    community &&
    (community.visibility === 'PUBLIC' || community.members.length > 0 || user.role === 'ADMIN');
  return { title: pageTitle(visible ? community.name : 'Communauté') };
}

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
