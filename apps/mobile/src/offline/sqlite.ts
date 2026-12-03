/* The web build (used only for tests) has no encrypted store; changes go straight to the server. */
import type { LocalDb } from './db';

export async function openOfflineDb(): Promise<LocalDb | null> { return null; }
