"use server";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { LOCALE_COOKIE, normalizeLocale } from "@/lib/i18n";

export async function setLocaleAction(form: FormData): Promise<void> {
  const locale = normalizeLocale(String(form.get("locale") ?? ""));
  const jar = await cookies();
  jar.set(LOCALE_COOKIE, locale, { path: "/", maxAge: 31536000, sameSite: "lax" });
  redirect(String(form.get("back") ?? "/w/settings"));
}
