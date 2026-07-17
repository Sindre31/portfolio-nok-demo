import { NextRequest, NextResponse } from 'next/server';

// Last prices from Nordnet's public (unauthenticated) search API. The other
// deliberate exception to the no-external-calls rule: only ticker symbols and
// fund names leave the server — never quantities, balances or any user identity. The
// lookup runs server-side so the browser still talks only to this origin,
// and Nordnet sees Vercel's IP, not the user's.
export const dynamic = 'force-dynamic';

interface NordnetInstrument {
  display_symbol?: string;
  display_name?: string;
  currency?: string;
  last_price?: { price?: number };
  close_price?: { price?: number };
}

interface NordnetGroup {
  display_group_type?: string;
  results?: NordnetInstrument[];
}

const NN = 'https://public.nordnet.no/api/2';

export async function GET(req: NextRequest) {
  const tickers = (req.nextUrl.searchParams.get('tickers') || '')
    .split(',')
    .map((t) => t.trim().toUpperCase())
    .filter(Boolean)
    .slice(0, 25);
  if (!tickers.length) return NextResponse.json({ error: 'no tickers' }, { status: 400 });

  try {
    // the 401 from /login still sets the anonymous session cookies
    const login = await fetch(NN + '/login', { headers: { Accept: 'application/json' }, cache: 'no-store' });
    const cookie = login.headers
      .getSetCookie()
      .map((c) => c.split(';')[0])
      .join('; ');

    const quotes: Record<string, { price: number; currency: string; name: string }> = {};
    const errors: string[] = [];
    for (const t of tickers) {
      try {
        const r = await fetch(NN + '/main_search?query=' + encodeURIComponent(t) + '&search_space=ALL&limit=5', {
          headers: { Accept: 'application/json', 'client-id': 'NEXT', cookie },
          cache: 'no-store',
        });
        if (!r.ok) {
          errors.push(t);
          continue;
        }
        const groups = (await r.json()) as NordnetGroup[];
        // Stocks match on exact ticker symbol; funds have no ticker, so they
        // match on the fund name (Nordnet returns it as display_symbol too).
        // Fund share classes append a suffix ("… A", "… N"), so if nothing
        // matches exactly, fall back to the top-ranked fund whose name starts
        // with the query.
        let best: NordnetInstrument | null = null;
        let fundPrefix: NordnetInstrument | null = null;
        for (const g of groups || []) {
          const isFund = g.display_group_type === 'FUND';
          if (g.display_group_type !== 'EQUITY' && !isFund) continue;
          for (const it of g.results || []) {
            const sym = (it.display_symbol || '').toUpperCase();
            const name = (it.display_name || '').toUpperCase();
            if (sym === t || name === t) {
              if (!best || (it.currency === 'NOK' && best.currency !== 'NOK')) best = it;
            } else if (isFund && !fundPrefix && (sym.startsWith(t) || name.startsWith(t))) {
              fundPrefix = it;
            }
          }
        }
        const hit = best ?? fundPrefix;
        const price = hit?.last_price?.price ?? hit?.close_price?.price;
        if (hit && price != null) {
          quotes[t] = { price, currency: hit.currency || '', name: hit.display_name || '' };
        } else {
          errors.push(t);
        }
      } catch {
        errors.push(t);
      }
    }
    return NextResponse.json({ quotes, errors, at: new Date().toISOString() });
  } catch {
    return NextResponse.json({ error: 'Could not reach Nordnet' }, { status: 502 });
  }
}
