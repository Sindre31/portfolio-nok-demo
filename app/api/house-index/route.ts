import { NextRequest, NextResponse } from 'next/server';
import { BOLIGTYPER, SSB_REGIONS, ssbRegionForKommune } from '@/lib/finance';

// Norwegian house price index from Statistics Norway (SSB), table 07221
// "Prisindeks for brukte boliger", quarterly since 1992. One of the
// deliberate exceptions to the no-external-calls rule; the SSB request
// carries no user data. When an address is given it goes to Kartverket's
// public address API (ws.geonorge.no) — a bare address string with no name
// or identity attached, sent from the server — solely to resolve which of
// SSB's eleven regional series to use. The address itself is stored only in
// the client's encrypted payload.
export const dynamic = 'force-dynamic';

interface JsonStat2 {
  dimension: { Tid: { category: { index: Record<string, number> } } };
  value: Array<number | null>;
}

async function resolveRegion(address: string): Promise<{ code: string; label: string } | null> {
  const res = await fetch(
    'https://ws.geonorge.no/adresser/v1/sok?treffPerSide=1&sok=' + encodeURIComponent(address),
    { headers: { Accept: 'application/json' }, cache: 'no-store' },
  );
  if (!res.ok) return null;
  const j = (await res.json()) as { adresser?: Array<{ kommunenummer?: string }> };
  const nr = j.adresser?.[0]?.kommunenummer;
  return nr ? ssbRegionForKommune(nr) : null;
}

export async function GET(req: NextRequest) {
  try {
    const address = (req.nextUrl.searchParams.get('address') || '').trim().slice(0, 200);
    const typeParam = req.nextUrl.searchParams.get('type') || '00';
    const typeCode = BOLIGTYPER[typeParam] ? typeParam : '00';
    let region = { code: 'TOTAL', label: SSB_REGIONS.TOTAL };
    let note: string | undefined;
    if (address) {
      const resolved = await resolveRegion(address).catch(() => null);
      if (resolved) region = resolved;
      else note = 'Address not found — using the national index';
    }

    const res = await fetch('https://data.ssb.no/api/v0/no/table/07221', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        query: [
          { code: 'Region', selection: { filter: 'item', values: [region.code === 'TOTAL' ? 'TOTAL' : region.code] } },
          { code: 'Boligtype', selection: { filter: 'item', values: [typeCode] } },
          { code: 'ContentsCode', selection: { filter: 'item', values: ['Boligindeks'] } },
        ],
        response: { format: 'json-stat2' },
      }),
      cache: 'no-store',
    });
    if (!res.ok) return NextResponse.json({ error: 'SSB responded ' + res.status }, { status: 502 });
    const stat = (await res.json()) as JsonStat2;

    const byYear: Record<string, number[]> = {};
    let latest = { period: '', index: 0 };
    for (const [period, pos] of Object.entries(stat.dimension.Tid.category.index)) {
      const v = stat.value[pos];
      if (v == null || v === 0) continue; // regional series pad early quarters with 0
      const year = period.slice(0, 4);
      (byYear[year] ||= []).push(v);
      if (period > latest.period) latest = { period, index: v };
    }
    const years: Record<string, number> = {};
    for (const [year, vals] of Object.entries(byYear)) {
      years[year] = Math.round((vals.reduce((s, x) => s + x, 0) / vals.length) * 100) / 100;
    }
    if (!latest.period) return NextResponse.json({ error: 'SSB returned no data' }, { status: 502 });

    return NextResponse.json(
      {
        years,
        latest,
        fetched: new Date().toISOString().slice(0, 10),
        region,
        boligtype: { code: typeCode, label: BOLIGTYPER[typeCode] },
        note,
        source: 'SSB 07221',
      },
      { headers: { 'Cache-Control': 'private, max-age=3600' } },
    );
  } catch {
    return NextResponse.json({ error: 'Could not reach SSB' }, { status: 502 });
  }
}
