"use client";

import { useActionState } from "react";
import Link from "next/link";
import type { AuthState } from "./actions";
import { Logo } from "@/components/brand/Logo";
import { t as translate, type Locale } from "@/lib/i18n";

export function AuthForm({ mode, action, next, notice, locale = "ko" }: { mode: "login" | "register"; action: (prev: AuthState, form: FormData) => Promise<AuthState>; next?: string; notice?: string; locale?: Locale }) {
  const [state, formAction, pending] = useActionState(action, undefined);
  const t = (k: Parameters<typeof translate>[1]) => translate(locale, k);
  const ko = locale === "ko";
  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col justify-center px-6">
      <Link href="/" className="mb-10 inline-flex">
        <Logo size={26} withWord />
      </Link>
      <h1 className="t-display">{mode === "login" ? t("auth.login") : t("auth.register")}</h1>
      {notice && <p className="mt-3 text-sm text-ink-2">{notice}</p>}
      <form action={formAction} className="mt-8 flex flex-col gap-4" data-testid="auth-form">
        {next && <input type="hidden" name="next" value={next} />}
        {mode === "register" && (
          <label className="flex flex-col gap-1">
            <span className="label">{t("auth.name")}</span>
            <input className="input" name="displayName" required maxLength={60} autoComplete="name" />
          </label>
        )}
        <label className="flex flex-col gap-1">
          <span className="label">{t("auth.email")}</span>
          <input className="input" name="email" type="email" required autoComplete="email" />
        </label>
        <label className="flex flex-col gap-1">
          <span className="label">{t("auth.password")}</span>
          <input className="input" name="password" type="password" required minLength={mode === "register" ? 8 : 1} autoComplete={mode === "register" ? "new-password" : "current-password"} />
        </label>
        {state?.error && (
          <p className="text-sm text-accent" role="alert">
            {state.error}
          </p>
        )}
        <button className="btn btn-primary mt-2 justify-center" disabled={pending} type="submit" data-testid={mode === "login" ? "auth-login" : "auth-register"}>
          {pending ? "…" : mode === "login" ? t("auth.login") : t("auth.register")}
        </button>
      </form>
      <p className="mt-6 text-sm text-ink-2">
        {mode === "login" ? (
          <>
            {t("auth.toRegister")} ·{" "}
            <Link className="underline" href="/register">
              {t("auth.register")}
            </Link>
          </>
        ) : (
          <>
            {t("auth.toLogin")} ·{" "}
            <Link className="underline" href="/login">
              {t("auth.login")}
            </Link>
          </>
        )}
      </p>
    </main>
  );
}
