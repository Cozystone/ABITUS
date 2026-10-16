import { NextResponse, type NextRequest } from "next/server";

/** Cheap gate: unauthenticated visitors to /w/* go to /login. The layout performs the real session check. */
export function proxy(req: NextRequest) {
  if (req.nextUrl.pathname.startsWith("/w") && !req.cookies.get("motive_session")) {
    const url = req.nextUrl.clone();
    url.pathname = "/login";
    return NextResponse.redirect(url);
  }
  return NextResponse.next();
}

export const config = { matcher: ["/w/:path*"] };
