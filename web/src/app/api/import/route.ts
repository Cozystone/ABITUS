import { withUser, ApiError } from "@/lib/api";
import { createImportJob, listImportJobs, isImportSource, stripItems, MAX_IMPORT_BYTES } from "@/lib/import";

/** Upload one export file (or ZIP) for a source; parsing is synchronous, saving continues after the response. */
export async function POST(req: Request) {
  return withUser(async (user) => {
    const form = await req.formData().catch(() => {
      throw new ApiError(400, "Expected multipart form data");
    });
    const source = String(form.get("source") ?? "");
    if (!isImportSource(source)) throw new ApiError(400, "Unknown import source");
    const file = form.get("file");
    if (!(file instanceof File)) throw new ApiError(400, "Missing file");
    if (file.size > MAX_IMPORT_BYTES) throw new ApiError(413, "File too large (max 40 MB)");
    const buf = Buffer.from(await file.arrayBuffer());
    const job = await createImportJob(user.workspaceId, { source, fileName: file.name, buf });
    return { job: stripItems(job) };
  });
}

export async function GET() {
  return withUser(async (user) => ({ jobs: await listImportJobs(user.workspaceId) }));
}
