import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { getCanvas, listEntities } from "@/lib/services/workspace";
import { CanvasEditor } from "@/components/canvas/CanvasEditor";

export const dynamic = "force-dynamic";

export default async function CanvasPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  const { id } = await params;
  const data = await getCanvas(user.workspaceId, id);
  if (!data) notFound();
  const archive = await listEntities(user.workspaceId, { limit: 300 });
  return <CanvasEditor canvasId={id} name={data.doc.name} initialCamera={data.doc.camera} initialObjects={data.objects} entities={[...data.entities, ...archive.filter((a) => !data.entities.some((e) => e.id === a.id))]} />;
}
