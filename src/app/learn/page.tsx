import LearnOverview from "@/components/LearnOverview";
import { getViewer } from "@/lib/auth";
import { getLearnState } from "@/lib/learnServer";

export const dynamic = "force-dynamic";

export const metadata = { title: "Learn · Chess Repertoire" };

export default async function LearnPage() {
  const viewer = await getViewer();
  return (
    <LearnOverview
      pro={Boolean(viewer?.pro)}
      state={viewer ? await getLearnState(viewer.id) : null}
    />
  );
}
