"use client";

import { useActionState } from "react";
import Link from "next/link";
import type { AuthState } from "./actions";

export function AuthForm({ mode, action, next, notice }: { mode: "login" | "register"; action: (prev: AuthState, form: FormData) => Promise<AuthState>; next?: string; notice?: string }) {
  const [state, formAction, pending] = useActionState(action, undefined);
  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col justify-center px-6">
      <Link href="/" className="mb-10 text-[15px] font-semibold tracking-[0.12em]">
        MOTIVE
      </Link>
      <h1 className="t-display">{mode === "login" ? "Welcome back." : "Start your world."}</h1>
      <p className="t-body mt-2 text-ink-2">{mode === "login" ? "Your archive is where you left it." : "A private archive of what moves you. No tests, no feed."}</p>
      {notice && <p className="mt-3 text-sm text-ink-2">{notice}</p>}
      <form action={formAction} className="mt-8 flex flex-col gap-4" data-testid="auth-form">
        {next && <input type="hidden" name="next" value={next} />}
        {mode === "register" && (
          <label className="flex flex-col gap-1">
            <span className="label">Name</span>
            <input className="input" name="displayName" required maxLength={60} autoComplete="name" />
          </label>
        )}
        <label className="flex flex-col gap-1">
          <span className="label">Email</span>
          <input className="input" name="email" type="email" required autoComplete="email" />
        </label>
        <label className="flex flex-col gap-1">
          <span className="label">Password</span>
          <input className="input" name="password" type="password" required minLength={mode === "register" ? 8 : 1} autoComplete={mode === "register" ? "new-password" : "current-password"} />
        </label>
        {state?.error && (
          <p className="text-sm text-accent" role="alert">
            {state.error}
          </p>
        )}
        <button className="btn btn-primary mt-2 justify-center" disabled={pending} type="submit">
          {pending ? "…" : mode === "login" ? "Log in" : "Create my world"}
        </button>
      </form>
      <p className="mt-6 text-sm text-ink-2">
        {mode === "login" ? (
          <>
            New here? <Link className="underline" href="/register">Start your world</Link>
          </>
        ) : (
          <>
            Already have one? <Link className="underline" href="/login">Log in</Link>
          </>
        )}
      </p>
    </main>
  );
}
