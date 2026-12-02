import { PlayTracker, prepare } from './plays.ts';
const t = new PlayTracker();
document.addEventListener('timeupdate', (e) => {
  const m = e.target;
  if (!(m instanceof HTMLMediaElement) || !t.tick(location.href.split('#')[0]!, m.currentTime, m.duration)) return;
  // On Spotify the address is the page, not the track, so the track link is used instead.
  const link = location.hostname === 'open.spotify.com' ? document.querySelector<HTMLAnchorElement>('[data-testid="now-playing-widget"] a[href*="/track/"]')?.href : location.href;
  const title = navigator.mediaSession?.metadata?.title || document.title;
  const p = link ? prepare(link, title) : null;
  if (p) void chrome.runtime.sendMessage({ type: 'play', ...p });
}, true);
// A pause after a counted play (D05-03): how long it was really played, never what or where beyond the play itself.
document.addEventListener('pause', (e) => {
  if (!(e.target instanceof HTMLMediaElement)) return;
  const secs = t.playedOnPause(location.href.split('#')[0]!);
  if (secs > 0) void chrome.runtime.sendMessage({ type: 'pause', seconds: secs });
}, true);
