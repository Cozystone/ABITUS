import { requireUser } from "@/lib/auth";
import { getLocale } from "@/lib/i18n-server";
import { listImportJobs } from "@/lib/import";
import { ImportPanel } from "@/components/import/ImportPanel";

export const dynamic = "force-dynamic";

export default async function ImportPage() {
  const user = await requireUser();
  const jobs = await listImportJobs(user.workspaceId);
  return (
    <div className="mx-auto max-w-3xl px-4 py-6 md:px-6" data-testid="import-page">
      <h1 className="t-display">{(await getLocale()) === "ko" ? "이미 가진 것 가져오기" : "Bring what you already have"}</h1>
      <p className="t-body mt-2 max-w-xl text-ink-2">
        Years of taste already live in other services. Upload an export file and MOTIVE turns it into your world, with the source kept on every item. Nothing is sent anywhere else.
      </p>
      <ImportPanel initialJobs={jobs.map((j) => ({ ...j, createdAt: j.createdAt.toISOString(), updatedAt: j.updatedAt.toISOString(), finishedAt: j.finishedAt?.toISOString() ?? null }))} />
    </div>
  );
}
