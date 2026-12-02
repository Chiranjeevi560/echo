import type { AiInferencePort } from '../../../application/ports.ts';

/** Embeddings from an OpenAI-compatible endpoint (`POST {url}` with { model, input }). Results are re-normalised to
 *  unit length and checked for size, so a misbehaving provider cannot pass wrong shapes inward. */
export function httpEmbeddings(opts: { url: string; model: string; apiKey?: string; dimensions: number; fetch?: typeof fetch; timeoutMs?: number }): AiInferencePort {
  const f = opts.fetch ?? fetch;
  return {
    dimensions: opts.dimensions,
    async embed(texts) {
      if (!texts.length) return [];
      const r = await f(opts.url, { method: 'POST', redirect: 'error', signal: AbortSignal.timeout(opts.timeoutMs ?? 3000),
        headers: { 'content-type': 'application/json', ...(opts.apiKey ? { authorization: `Bearer ${opts.apiKey}` } : {}) },
        body: JSON.stringify({ model: opts.model, input: texts, dimensions: opts.dimensions }) });
      if (!r.ok) throw new Error(`embedding request failed: ${r.status}`);
      const j = (await r.json()) as { data?: { index: number; embedding: number[] }[] };
      if (!Array.isArray(j.data) || j.data.length !== texts.length) throw new Error('embedding response has the wrong count');
      return [...j.data].sort((a, b) => a.index - b.index).map((d) => {
        if (d.embedding.length !== opts.dimensions || d.embedding.some((x) => !Number.isFinite(x))) throw new Error('embedding response has the wrong shape');
        const v = Float32Array.from(d.embedding), n = Math.hypot(...v);
        if (n === 0) throw new Error('embedding is all zeros');
        return v.map((x) => x / n);
      });
    },
  };
}
