// Every error the API returns is { error: ErrorCode, message } with a code from this list and these words (D01-08).
// Clients show `message` as is; a code missing here fails the route sweep test.
export const ERRORS = {
  OFFLINE: 'Cannot reach Echo. Check your connection.', SIGN_IN: 'Your session ended. Sign in again.', SLOW_DOWN: 'Too many tries. Wait a minute, then try again.',
  HANDLE_TAKEN: 'That handle is taken. Pick another.', CONFLICT: 'You already posted a card today.', OPENS_AT_9PM: 'Drafts open at 9 PM.', GHOST_MODE: 'Ghost Mode is on, so nothing was saved.',
  CONSENT_NEEDED: 'Turn on Personalization in You to save things.', SENSITIVE_CONSENT_NEEDED: 'This looks sensitive. Turn on Sensitive items in You to save it.',
  NO_SUCH_PERSON: 'No one has that handle.', CIRCLE_FULL: 'Your circle is full at 25 people.', DRAFT_NOT_FOUND: 'That draft is gone.', PASSKEY_REJECTED: 'That passkey did not work.',
  WRONG_PASSKEY: 'That passkey belongs to another account.', FLOW_EXPIRED: 'That took too long. Start again.', FORBIDDEN: 'You cannot do that.', NOT_FOUND: 'That is gone.',
  STEP_UP: 'For your safety, confirm it is you, then try again.', STEP_UP_FAILED: 'That did not confirm it is you. Try again.',
  RECOVERY_REJECTED: 'That handle and code do not match an unused recovery code.', CURRENT_SESSION: 'This is the device you are using. Use Sign out instead.', TERMS: 'Accept the community guidelines and terms to continue.',
  PHONE_STEP_UP: 'To confirm it is you, sign out and sign in again, then try within five minutes.', BAD_REQUEST: 'Check what you entered and try again.',
  BAD_ORIGIN: 'That request came from somewhere Echo does not trust.', OAUTH_REJECTED: 'Your provider did not confirm the sign-in. Try again.',
  BLOCKED: 'That looks private, so nothing was stored.', IDEMPOTENCY_REUSED: 'That request key was already used for something else.',
  IDEMPOTENCY_IN_PROGRESS: 'That request is still being handled. Try again in a moment.', UNAVAILABLE: 'Echo is busy. Try again shortly.',
  INTERNAL: 'Something went wrong. Try again.',
} as const;
export type ErrorCode = keyof typeof ERRORS;
export const isErrorCode = (c: string): c is ErrorCode => Object.hasOwn(ERRORS, c);
