import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { getLocale } from "@/lib/i18n-server";
import { AppShell } from "@/components/shell/AppShell";

export default async function WorkspaceLayout({ children }: { children: React.ReactNode }) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  const locale = await getLocale();
  return (
    <AppShell workspaceId={user.workspaceId} displayName={user.displayName} locale={locale}>
      {children}
    </AppShell>
  );
}
