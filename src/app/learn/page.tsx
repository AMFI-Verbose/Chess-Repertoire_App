import LearnOverview from "@/components/LearnOverview";
import { getViewer } from "@/lib/auth";

export const metadata = { title: "Learn · Chess Repertoire" };

export default async function LearnPage() {
  const viewer = await getViewer();
  return <LearnOverview pro={Boolean(viewer?.pro)} />;
}
