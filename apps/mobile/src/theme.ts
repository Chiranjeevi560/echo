import { CARD, COLLIDE as COLLIDE_OKLCH, DARK, hex, INK, LIGHT, palette, type Palette } from '@echo/shared/tokens';
import { useColorScheme } from 'react-native';
import { useLook } from './look';

/* Every color comes from the shared OKLCH tokens, converted once, so the phone and web apps match. */
const light = { ...palette(LIGHT), scrim: 'rgba(13,24,31,0.55)' };
const dark = { ...palette(DARK), scrim: 'rgba(0,0,0,0.65)' };
export type Theme = Palette & { scrim: string };
/** The palette for the person's Appearance choice: System follows the phone, Light and Dark override it. */
export function useTheme(): Theme { const sys = useColorScheme(), { look } = useLook(); return (look === 'system' ? sys === 'dark' : look === 'dark') ? dark : light; }
export { INK };
export const DOMAIN: Readonly<Record<string, string>> = Object.fromEntries(Object.entries(CARD).map(([k, v]) => [k, hex(v)]));
export const COLLIDE = COLLIDE_OKLCH.map(hex);
