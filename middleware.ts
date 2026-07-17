import { NextRequest, NextResponse } from 'next/server';

// Server-side gate: HTTP Basic Auth against SITE_PASSWORD (env only, never
// committed). Fails closed — if the variable is missing, nothing is served.
function constantTimeEqual(a: string, b: string): boolean {
  const len = Math.max(a.length, b.length, 1);
  let diff = a.length === b.length ? 0 : 1;
  for (let i = 0; i < len; i++) {
    diff |= (a.charCodeAt(i % a.length) || 0) ^ (b.charCodeAt(i % b.length) || 0);
  }
  return diff === 0;
}

export function middleware(req: NextRequest) {
  // Public demo deployment: no real financial data ever reaches this origin
  // (see README — local-first, client-only storage), so the Basic Auth gate
  // is pointless friction here and is skipped.
  if (process.env.NEXT_PUBLIC_DEMO === 'true') return NextResponse.next();

  const expected = process.env.SITE_PASSWORD;
  const auth = req.headers.get('authorization') || '';

  if (expected && auth.startsWith('Basic ')) {
    try {
      const decoded = atob(auth.slice(6));
      const given = decoded.slice(decoded.indexOf(':') + 1);
      if (constantTimeEqual(given, expected)) return NextResponse.next();
    } catch {
      // fall through to 401
    }
  }

  return new NextResponse(expected ? 'Authentication required' : 'SITE_PASSWORD is not configured', {
    status: 401,
    headers: { 'WWW-Authenticate': 'Basic realm="portfolio", charset="UTF-8"' },
  });
}

// The manifest and app icons are exempt from Basic Auth: browsers fetch the
// manifest without credentials during PWA install, and these files carry only
// static branding — never user data.
export const config = {
  matcher: ['/((?!_next/static|_next/image|manifest\\.webmanifest|icon\\.svg|apple-icon\\.png).*)'],
};
