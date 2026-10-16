import { redirect } from "next/navigation";

export default async function LegacyCanvasById({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  redirect(`/w/world?view=board&canvas=${encodeURIComponent(id)}`);
}
