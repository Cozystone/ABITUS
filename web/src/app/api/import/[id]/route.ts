import { withUser, ApiError } from "@/lib/api";
import { getImportJob, scheduleSlice } from "@/lib/import";

/** Job status. A job still "running" whose last update is older than 20 s gets another processing slice (resume). */
export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  return withUser(async (user) => {
    const { id } = await ctx.params;
    const job = await getImportJob(user.workspaceId, id);
    if (!job) throw new ApiError(404, "No such import");
    const stale = Date.now() - new Date(job.updatedAt).getTime() > 20_000;
    if ((job.status === "queued" || job.status === "running") && job.processed < job.total && stale) scheduleSlice(job.id);
    return { job };
  });
}

/** Explicit resume (after a cold start or a failed slice). */
export async function POST(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  return withUser(async (user) => {
    const { id } = await ctx.params;
    const job = await getImportJob(user.workspaceId, id);
    if (!job) throw new ApiError(404, "No such import");
    if (job.processed < job.total) scheduleSlice(job.id);
    return { job };
  });
}
