import { NextResponse, type NextRequest } from "next/server";
/** Tells pages which address was asked for, so login can return people to it. Access is checked in the pages themselves. */
export function proxy(req: NextRequest) {
  const h = new Headers(req.headers);
  h.set("x-path", req.nextUrl.pathname + req.nextUrl.search);
  return NextResponse.next({ request: { headers: h } });
}
export const config = { matcher: ["/((?!_next/|api/|favicon).*)"] };
