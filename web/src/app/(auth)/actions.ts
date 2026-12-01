"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { loginUser, registerUser, destroySession } from "@/lib/auth";

const Register = z.object({
  email: z.string().email(),
  password: z.string().min(8, "Password must be at least 8 characters"),
  displayName: z.string().min(1).max(60),
});
const Login = z.object({ email: z.string().email(), password: z.string().min(1), next: z.string().optional() });

/** Only same-origin app paths may be used as post-login destinations. */
function safeNext(next: string | undefined): string {
  if (next?.startsWith("/oauth/authorize?")) return next;
  return next && /^\/(w|m)\//.test(next) && !next.startsWith("//") ? next : "/w/home";
}

export type AuthState = { error?: string } | undefined;

export async function registerAction(_prev: AuthState, form: FormData): Promise<AuthState> {
  const parsed = Register.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Invalid input" };
  try {
    await registerUser(parsed.data.email, parsed.data.password, parsed.data.displayName);
  } catch (e) {
    return { error: (e as Error).message };
  }
  redirect("/w/home");
}

export async function loginAction(_prev: AuthState, form: FormData): Promise<AuthState> {
  const parsed = Login.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: "Enter your email and password" };
  try {
    await loginUser(parsed.data.email, parsed.data.password);
  } catch (e) {
    return { error: (e as Error).message };
  }
  redirect(safeNext(parsed.data.next));
}

export async function logoutAction(): Promise<void> {
  await destroySession();
  redirect("/");
}
