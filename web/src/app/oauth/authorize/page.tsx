import { redirect } from "next/navigation";
import { getCurrentUser, requireUser } from "@/lib/auth";
import { authorize, callback, issuer, validRequest } from "@/lib/mcp/oauth";

export default async function Consent({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const params = new URLSearchParams();
  for (const [k,v] of Object.entries(await searchParams)) if (typeof v === "string") params.set(k,v);
  if (!validRequest(params)) return <main className="p-8">연결 요청을 확인할 수 없어요.</main>;
  const query = params.toString();
  const user = await getCurrentUser();
  if (!user) redirect("/login?next=" + encodeURIComponent("/oauth/authorize?" + query));
  const workspace = user.workspaceId;
  async function decide(form: FormData) {
    "use server";
    const current = await requireUser();
    const request = new URLSearchParams(query);
    if (current.workspaceId !== workspace || !validRequest(request)) throw new Error("Account changed");
    const url = new URL(callback);
    url.searchParams.set("iss", issuer);
    if (request.has("state")) url.searchParams.set("state", request.get("state")!);
    if (form.get("decision") === "allow") url.searchParams.set("code", await authorize(workspace, request));
    else url.searchParams.set("error", "access_denied");
    redirect(url.toString());
  }
  return <main className="mx-auto max-w-md px-6 py-20">
    <h1 className="t-title">ChatGPT에 보관함 연결</h1>
    <p className="my-4">{user.displayName}님의 보관함에서 작품, 취향 요약, 연결, 경험을 읽도록 허용할까요?</p>
    <p className="t-small text-ink-2">AI에서 제외한 항목은 공유하지 않습니다. 연결 화면에서 언제든 해제할 수 있습니다.</p>
    <form action={decide} className="mt-6 flex gap-2"><button name="decision" value="deny" className="btn">취소</button><button name="decision" value="allow" className="btn btn-primary">읽기 허용</button></form>
  </main>;
}
