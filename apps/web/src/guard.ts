/* The privacy guard, built as its own file (/guard.js) and loaded when the Log tab opens, so the app's first load
   stays within its budget (ADR 0013). The service worker caches it with the shell, so the check works offline. */
export { guardCapture } from '../../../packages/shared/src/privacy/sensitiveCategoryGuard.ts';
