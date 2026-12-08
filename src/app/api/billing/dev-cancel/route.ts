import { NextResponse } from "next/server";

import { getViewer } from "@/lib/auth";
import { cancelDevGrant, devBillingAllowed } from "@/lib/billing";

export const dynamic = "force-dynamic";

/** Turn off a local grant, so the free experience can be tested again. */
export async function POST() {
  const viewer = await getViewer();
  if (!viewer) return NextResponse.json({ error: "Sign in first." }, { status: 401 });
  if (!devBillingAllowed()) {
    return NextResponse.json({ error: "Not available here." }, { status: 403 });
  }
  await cancelDevGrant(viewer.id);
  return NextResponse.json({ url: "/settings" });
}
