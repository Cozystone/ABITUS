import "server-only";
import { NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUser, type CurrentUser } from "@/lib/auth";

export class ApiError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

export async function withUser<T>(fn: (user: CurrentUser) => Promise<T>): Promise<NextResponse> {
  try {
    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: "Unauthenticated" }, { status: 401 });
    const data = await fn(user);
    return NextResponse.json(data);
  } catch (err) {
    if (err instanceof ApiError) return NextResponse.json({ error: err.message }, { status: err.status });
    if (err instanceof z.ZodError) return NextResponse.json({ error: "Invalid request", issues: err.issues }, { status: 400 });
    console.error(err);
    return NextResponse.json({ error: (err as Error).message ?? "Internal error" }, { status: 500 });
  }
}

export async function parseJson<T>(req: Request, schema: z.ZodType<T>): Promise<T> {
  const body = await req.json().catch(() => {
    throw new ApiError(400, "Body must be JSON");
  });
  return schema.parse(body);
}
