import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { listEntities } from "@/lib/services/workspace";
import { MobileCapture } from "@/components/mobile/MobileCapture";
import { MobileNav } from "@/components/MobileNav";

export const dynamic = "force-dynamic";

export default async function MobileCapturePage({ searchParams }: { searchParams: Promise<{ saved?: string; error?: string }> }) {
  const user = await getCurrentUser();
  if (!user) redirect(`/login?next=${encodeURIComponent("/m/capture")}`);
  const { saved, error } = await searchParams;
  const jar = await cookies();
  const pending = jar.get("motive_pending_share")?.value ?? null;
  const recent = await listEntities(user.workspaceId, { limit: 12 });
  return (
    <>
      <MobileCapture recent={recent} savedIds={saved ? saved.split(",") : []} error={error ?? null} pendingShare={pending} />
      <MobileNav />
    </>
  );
}
