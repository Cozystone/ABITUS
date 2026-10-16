import { redirect } from "next/navigation";

export default async function LegacyGraph({ searchParams }: { searchParams: Promise<{ focus?: string }> }) {
  const { focus } = await searchParams;
  redirect(`/w/world?view=constellation${focus ? `&focus=${encodeURIComponent(focus)}` : ""}`);
}
