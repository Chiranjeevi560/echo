import type { AdExchangePort, Bid } from '../../../application/ports.ts';

/** An OpenRTB 2.6 bidder over HTTP. Only consented, k-anonymous segment ids and a coarse region are sent; never a
 *  person, device or address. A hard timeout bounds every auction (Wave 4 adds the full exchange). */
export function openRtbExchange(opts: { url: string; bidder: string; fetch?: typeof fetch }): AdExchangePort {
  const f = opts.fetch ?? fetch;
  return {
    async bid(req, timeoutMs) {
      const r = await f(opts.url, { method: 'POST', redirect: 'error', signal: AbortSignal.timeout(timeoutMs),
        headers: { 'content-type': 'application/json', 'x-openrtb-version': '2.6' },
        body: JSON.stringify({ id: req.id, imp: [{ id: req.slot, bidfloor: req.floorMinor / 100, bidfloorcur: 'USD' }],
          user: { data: [{ segment: req.segments.map((id) => ({ id })) }] }, device: { geo: req.region ? { region: req.region } : {} }, tmax: timeoutMs }) }).catch(() => null);
      if (!r || r.status === 204 || !r.ok) return [];
      const j = (await r.json().catch(() => null)) as { seatbid?: { bid?: { price: number; crid: string; impid: string }[] }[] } | null;
      const bids: Bid[] = [];
      for (const s of j?.seatbid ?? []) for (const b of s.bid ?? []) {
        const priceMinor = Math.round(b.price * 100);
        if (b.impid === req.slot && Number.isFinite(priceMinor) && priceMinor >= req.floorMinor && /^[\w-]{1,64}$/.test(b.crid)) bids.push({ bidder: opts.bidder, priceMinor, creativeId: b.crid });
      }
      return bids;
    },
  };
}
