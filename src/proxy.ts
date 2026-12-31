import { createHash, timingSafeEqual } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";

const digest = (value: string) => createHash("sha256").update(value).digest();

function hasPassword(request: NextRequest, password: string): boolean {
  const [scheme, encoded = ""] = (request.headers.get("authorization") ?? "").split(" ");
  if (scheme?.toLowerCase() !== "basic") return false;
  const credentials = Buffer.from(encoded, "base64").toString("utf8");
  const given = credentials.slice(credentials.indexOf(":") + 1);
  return timingSafeEqual(digest(given), digest(password));
}

export function proxy(request: NextRequest) {
  // Browsers attach saved credentials to requests from other sites, so refuse writes that come from one.
  const site = request.headers.get("sec-fetch-site");
  if (!["GET", "HEAD"].includes(request.method) && (site === "cross-site" || site === "same-site")) {
    return NextResponse.json({ error: { code: "cross_site", message: "Cross-site request refused." } }, { status: 403 });
  }

  const password = process.env.REPOPULSE_PASSWORD;
  if (password && !hasPassword(request, password)) {
    return new NextResponse("Password required.", {
      status: 401,
      headers: { "WWW-Authenticate": 'Basic realm="RepoPulse", charset="UTF-8"' },
    });
  }
  return NextResponse.next();
}

export const config = { matcher: "/((?!_next/static/).*)" };
