import { notFound } from "next/navigation";

import { prisma } from "@/lib/prisma";
import PlayVsEngine from "@/components/PlayVsEngine";
import { getViewer } from "@/lib/auth";
import { canSeeOwned } from "@/lib/access";

export const dynamic = "force-dynamic";

export default async function PlayPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;

  const [repertoire, viewer] = await Promise.all([
    prisma.repertoire.findUnique({
      where: { id },
      select: { id: true, name: true, side: true, userId: true },
    }),
    getViewer(),
  ]);

  if (!repertoire) notFound();
  if (!canSeeOwned(repertoire, viewer?.id ?? null)) notFound();

  return (
    <PlayVsEngine
      repertoireId={repertoire.id}
      name={repertoire.name}
      side={repertoire.side === "black" ? "black" : "white"}
    />
  );
}
