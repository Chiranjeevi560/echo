/* Opens the offline store with SQLCipher (D02-08): a random 256-bit key made on first use and kept in the Keychain
   or Keystore, readable only on this device while it is unlocked. If SQLCipher is not in the build (Expo Go), the
   store refuses to open rather than write anything unencrypted; the app then sends changes directly. */
import { getRandomBytesAsync } from 'expo-crypto';
import * as SecureStore from 'expo-secure-store';
import { openDatabaseAsync, type SQLiteDatabase } from 'expo-sqlite';
import { SCHEMA, type LocalDb } from './db';
import { keyPragma, requireCipher } from './cipher';

const KEY = 'echo-offline-key', OPTS = { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY };

async function key(): Promise<string> {
  const have = await SecureStore.getItemAsync(KEY, OPTS);
  if (have) return have;
  const hex = Array.from(await getRandomBytesAsync(32), (b) => b.toString(16).padStart(2, '0')).join('');
  await SecureStore.setItemAsync(KEY, hex, OPTS);
  return hex;
}

export async function openOfflineDb(): Promise<LocalDb | null> {
  let db: SQLiteDatabase | null = null;
  try {
    db = await openDatabaseAsync('echo-offline.db');
    await db.execAsync(keyPragma(await key())); // must come before anything else touches the file
    await requireCipher((sql) => db!.getAllAsync<Record<string, unknown>>(sql));
    await db.execAsync('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');
    await db.execAsync(SCHEMA);
  } catch {
    await db?.closeAsync().catch(() => undefined);
    return null;
  }
  const d = db;
  return {
    exec: (sql) => d.execAsync(sql),
    run: async (sql, params = []) => ({ changes: (await d.runAsync(sql, params)).changes }),
    all: (sql, params = []) => d.getAllAsync(sql, params),
    tx: async (fn) => { let out: Awaited<ReturnType<typeof fn>> | undefined; await d.withExclusiveTransactionAsync(async () => { out = await fn(); }); return out as Awaited<ReturnType<typeof fn>>; },
  };
}
