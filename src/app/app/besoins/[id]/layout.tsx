import type { Metadata } from 'next';
import { pageTitle } from '@/lib/titles';
import { prisma } from '@/lib/prisma';
import { requireUser } from '@/lib/session';
import { canViewNeed } from '@/lib/access';

/** Titre de l'onglet : celui du besoin, seulement pour qui peut le voir. */
export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  const user = await requireUser();
  const need = await prisma.need.findUnique({
    where: { id },
    select: { id: true, title: true, status: true, authorId: true, communityId: true },
  });
  return { title: pageTitle(need && (await canViewNeed(user, need)) ? need.title : 'Mission') };
}

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
