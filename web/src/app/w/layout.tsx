import Link from "next/link";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { logoutAction } from "@/app/(auth)/actions";
import { CaptureBar } from "@/components/CaptureBar";
import { NavLinks } from "@/components/NavLinks";
import { MobileNav } from "@/components/MobileNav";

export default async function WorkspaceLayout({ children }: { children: React.ReactNode }) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  return (
    <div className="flex h-screen flex-col">
      <header className="flex flex-wrap items-center gap-x-6 gap-y-1 border-b border-line bg-paper px-4 py-2">
        <Link href="/w/archive" className="serif text-lg">
          MOTIVE
        </Link>
        <div className="hidden md:block">
          <NavLinks />
        </div>
        <div className="ml-auto flex items-center gap-3">
          <span className="label hidden sm:inline">{user.displayName}</span>
          <form action={logoutAction}>
            <button className="btn btn-ghost" type="submit">
              Log out
            </button>
          </form>
        </div>
      </header>
      <div className="hidden md:block">
        <CaptureBar />
      </div>
      <main className="min-h-0 flex-1 overflow-auto pb-16 md:pb-0">{children}</main>
      <MobileNav />
    </div>
  );
}
