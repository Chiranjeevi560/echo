import type { LogItem } from '@echo/shared/contracts';

/**
 * Turns whatever another app shares into a link and a title. Apps share differently: some send a URL field,
 * most send one text blob like "Song title by Artist https://open.spotify.com/track/…". The native share extension
 * (iOS NSExtension, Android ACTION_SEND) will hand its payload to this same function.
 */
export interface SharedPayload { url?: string | null; text?: string | null; title?: string | null }
export function parseShare(p: SharedPayload): { url: string; title: string } | null {
  const text = (p.text ?? '').trim();
  const url = (p.url ?? '').trim() || /https:\/\/[^\s<>"]+/.exec(text)?.[0] || '';
  if (!/^https:\/\//.test(url)) return null;
  const fromText = text.replace(/https?:\/\/\S+/g, ' ').replace(/\s+/g, ' ').replace(/^[\s"“”'·:–-]+|[\s"“”'·:–-]+$/g, '').trim();
  const title = (p.title ?? '').trim() || fromText;
  return title ? { url: url.replace(/[).,!?]+$/, ''), title: title.slice(0, 200) } : null;
}
export type Send = (method: string, path: string, body?: unknown) => Promise<unknown>;
/** The single capture path for the paste screen today and the share extension later. */
export async function capture(send: Send, p: SharedPayload): Promise<'SAVED' | 'NEEDS_TITLE'> {
  const parsed = parseShare(p);
  if (!parsed) return 'NEEDS_TITLE';
  await send('POST', '/v1/capture', parsed);
  return 'SAVED';
}
export type { LogItem };
