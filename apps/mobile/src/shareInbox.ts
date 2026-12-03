/* Where shares from other apps arrive (D02-12, D02-13), and the one place they enter the outbox.
   - iOS: the share extension (plugins/ios/ShareViewController.swift) leaves one JSON file per share in the App
     Group container; drainSharedFiles() reads each into the outbox and deletes it.
   - Android: ShareReceiverActivity (plugins/android) turns ACTION_SEND text into echo://share?text=…&title=…,
     which arrives here as a link. */
import { Directory, File, Paths } from 'expo-file-system';
import { Platform } from 'react-native';
import type { SharedPayload } from './capture';

export const APP_GROUP = 'group.app.echo.mobile'; // the same as plugins/withShare.ts (checked by a test)

export function shareFromLink(link: string): SharedPayload | null {
  const m = /^echo:\/\/share\/?\?(.*)$/.exec(link);
  if (!m) return null;
  const q = new URLSearchParams(m[1]);
  const text = q.get('text')?.slice(0, 4000) ?? '', title = q.get('title')?.slice(0, 200) ?? '';
  return text ? { text, title } : null;
}

let draining: Promise<number> | null = null;
/** Moves every waiting iOS share into the outbox; a file is deleted only once it is safely queued (or unreadable).
    One drain at a time: two overlapping drains would read the same file and queue it twice under different keys. */
export function drainSharedFiles(save: (p: SharedPayload) => Promise<unknown>): Promise<number> {
  draining ??= drain(save).finally(() => { draining = null; });
  return draining;
}
async function drain(save: (p: SharedPayload) => Promise<unknown>): Promise<number> {
  if (Platform.OS !== 'ios') return 0;
  const root = Paths.appleSharedContainers[APP_GROUP];
  if (!root) return 0;
  const dir = new Directory(root, 'shares');
  if (!dir.exists) return 0;
  let n = 0;
  for (const f of dir.list()) {
    if (!(f instanceof File) || !f.name.endsWith('.json')) continue;
    let p: SharedPayload;
    try { const j = JSON.parse(f.textSync()) as { url?: unknown; text?: unknown; title?: unknown }; p = { url: typeof j.url === 'string' ? j.url : null, text: typeof j.text === 'string' ? j.text : null, title: typeof j.title === 'string' ? j.title : null }; }
    catch { f.delete(); continue; }
    try { await save(p); f.delete(); n++; } catch { /* stays for the next drain */ }
  }
  return n;
}

/** Ending a session deletes every iOS share still waiting, so none is saved into the next person's log (review
    finding 1). Waits for a drain in progress first, so a file it is reading is not left half-handled. */
export async function clearSharedFiles(): Promise<number> {
  await draining?.catch(() => undefined);
  if (Platform.OS !== 'ios') return 0;
  const root = Paths.appleSharedContainers[APP_GROUP];
  if (!root) return 0;
  const dir = new Directory(root, 'shares');
  if (!dir.exists) return 0;
  let n = 0;
  for (const f of dir.list()) if (f instanceof File) { f.delete(); n++; }
  return n;
}
