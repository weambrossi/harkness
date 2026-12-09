import { NextResponse, type NextRequest } from "next/server";
import { COOKIE_NAME, verifyLearnerToken } from "@/lib/auth/token";

/**
 * Everything except /join needs a student cookie (set after the class
 * passcode). Pages redirect to /join; API calls get a 401.
 */
export async function proxy(request: NextRequest) {
  const id = await verifyLearnerToken(request.cookies.get(COOKIE_NAME)?.value);
  if (id) return NextResponse.next();
  if (request.nextUrl.pathname.startsWith("/api/")) {
    return NextResponse.json({ error: "Join the class first." }, { status: 401 });
  }
  const url = request.nextUrl.clone();
  url.pathname = "/join";
  url.search = "";
  return NextResponse.redirect(url);
}

export const config = {
  matcher: ["/((?!join|_next/static|_next/image|favicon.ico|.*\\.(?:png|svg|ico|webmanifest)$).*)"],
};
