/* SQLCipher helpers kept free of native imports so they can be tested in Node. */

/** The raw-key form of PRAGMA key: no passphrase derivation, and the key never appears outside hex digits. */
export function keyPragma(hex: string): string {
  if (!/^[0-9a-f]{64}$/.test(hex)) throw new Error('offline key must be 64 hex digits');
  return `PRAGMA key = "x'${hex}'";`;
}
/** Fails closed: a build without SQLCipher answers cipher_version with nothing, and then nothing may be stored. */
export async function requireCipher(query: (sql: string) => Promise<Record<string, unknown>[]>): Promise<string> {
  const v = Object.values((await query('PRAGMA cipher_version'))[0] ?? {})[0];
  if (typeof v !== 'string' || !v) throw new Error('SQLCipher is not in this build');
  return v;
}
