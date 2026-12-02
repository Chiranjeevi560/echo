import { useColorScheme } from 'react-native';
const light = { bg: '#eaf0f2', surface: '#ffffff', fg: '#14232b', muted: '#4a5d67', line: '#c7d3d8', action: '#14232b', on: '#ffffff', focus: '#2446c8', danger: '#a8242f', scrim: 'rgba(13,24,31,0.55)' };
const dark: typeof light = { bg: '#0f1a20', surface: '#1a2a33', fg: '#eaf1f3', muted: '#a6b8c0', line: '#33474f', action: '#eaf1f3', on: '#14232b', focus: '#9db2ff', danger: '#ff9a9f', scrim: 'rgba(0,0,0,0.65)' };
export type Theme = typeof light;
export const useTheme = (): Theme => (useColorScheme() === 'dark' ? dark : light);
/* Card colors are the same in both themes; dark ink reads on all of them. */
export const INK = '#14171c';
export const DOMAIN: Record<string, string> = { MUSIC: '#ff8474', VIDEO: '#95acff', FILM_TV: '#95acff', BOOKS: '#f5c043', GAMES: '#62cd9b', FITNESS: '#62cd9b', PODCASTS: '#7fd0e0', SHOPPING: '#7fd0e0', LIFESTYLE: '#7fd0e0' };
export const COLLIDE = ['#ff8474', '#f5c043', '#95acff', '#62cd9b'];
