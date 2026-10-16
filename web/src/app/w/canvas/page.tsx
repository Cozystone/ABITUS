import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { ensureDefaultCanvas } from "@/lib/services/workspace";

export const dynamic = "force-dynamic";

export default async function CanvasIndex() {
  const user = await requireUser();
  const c = await ensureDefaultCanvas(user.workspaceId);
  redirect(`/w/canvas/${c.id}`);
}
