import { requireUser } from "@/lib/auth";
import { getLocale } from "@/lib/i18n-server";
import { listImportJobs } from "@/lib/import";
import { BrowserCapture } from "@/components/import/BrowserCapture";
import { ImportPanel } from "@/components/import/ImportPanel";

export const dynamic = "force-dynamic";

export default async function ImportPage() {
  const user = await requireUser();
  const jobs = await listImportJobs(user.workspaceId);
  return (
    <div className="mx-auto max-w-3xl px-4 py-6 md:px-6" data-testid="import-page">
      <h1 className="t-display">{(await getLocale()) === "ko" ? "이미 가진 것 가져오기" : "Bring what you already have"}</h1>
      <BrowserCapture />
      <ImportPanel initialJobs={jobs.map((j) => ({ ...j, createdAt: j.createdAt.toISOString(), updatedAt: j.updatedAt.toISOString(), finishedAt: j.finishedAt?.toISOString() ?? null }))} />
    </div>
  );
}
