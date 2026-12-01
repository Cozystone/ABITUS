import { requireUser } from "@/lib/auth";
import { getValidTokens } from "@/lib/connect/accounts";
import { liveBoards, livePins, pinImageUrl } from "@/lib/connect/providers/pinterest";

export const dynamic = "force-dynamic";
export default async function PinterestPage({ searchParams }: { searchParams: Promise<{ board?: string }> }) {
  const { workspaceId } = await requireUser();
  const { board } = await searchParams;
  try {
    const { tokens } = await getValidTokens(workspaceId, "pinterest");
    const boards = await liveBoards(tokens.accessToken);
    const current = boards.find(b => b.id === board);
    const pins = current ? await livePins(tokens.accessToken, current.id) : [];
    return <main className="mx-auto max-w-6xl p-8"><h1 className="t-title">Pinterest</h1>
      <nav className="my-5 flex flex-wrap gap-2">{boards.map(b => <a key={b.id} className="chip" aria-current={current?.id === b.id ? "page" : undefined} href={`?board=${encodeURIComponent(b.id)}`}>{b.name}</a>)}</nav>
      <div className="columns-3 gap-3 lg:columns-5">{pins.map(pin => <a className="mb-3 block break-inside-avoid" key={pin.id} href={`https://www.pinterest.com/pin/${encodeURIComponent(pin.id)}/`}>
        {pinImageUrl(pin) ? <img className="w-full rounded-lg" src={pinImageUrl(pin)} alt={pin.alt_text || pin.title || "Pin"} referrerPolicy="no-referrer" /> : pin.title}</a>)}</div>
      {!boards.length || (current && !pins.length) ? <p>아직 없어요.</p> : null}</main>;
  } catch { return <main className="p-8"><p>보드를 열 수 없어요.</p><a className="btn mt-3" href="/w/connect">연결 확인</a></main>; }
}
