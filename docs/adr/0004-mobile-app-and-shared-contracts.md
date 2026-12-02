# ADR 0004: Mobile app, shared contracts and safety controls

Status: accepted. Date: 2026-12-02.

## Decisions

### Two clients, one contract

`apps/mobile` (Expo, React Native) is the iOS and Android app. `apps/web` stays a separate, small web client
for shared-link previews and desktop. Both import `packages/shared`:

- `contracts/api.ts`: response types, event types, report reasons, consent wording and error messages.
  The API also imports the event types and report reasons, and a test checks the database accepts exactly
  those values.
- `design/tokens.ts`: every color, written in OKLCH. React Native cannot read OKLCH, so `hex()` converts
  them (OKLab matrices, clipped to sRGB). A test fails if the web stylesheet drifts from the tokens, and
  another checks text contrast on every card and theme.

Rejected: generating the web CSS from the tokens at build time. It is cleaner, but it changes the web build
for one small benefit while the test already catches drift.

### Development sign-in cannot reach a store build or a server

- Server: `devAuthDecision()` turns development sign-in on only when `NODE_ENV` is exactly `development`,
  `ECHO_DEV_AUTH=1` and the site is `localhost`. Asking for it anywhere else stops the server from starting.
  Tests start the real entry point with `NODE_ENV=production` and with no `NODE_ENV`, and expect it to refuse.
- Phone: the sign-in screen lives in `src/DevSignIn.tsx`, loaded only when `__DEV__` is true. Store builds set
  `__DEV__` to false, so the bundler removes the file. A test builds the production bundle and checks the
  development route is absent, and builds a development bundle and checks it is present, so the check cannot
  pass by accident.

### Block, mute and report

Both app stores reject social apps without them (Apple Guideline 1.2; Google Play user-generated content policy).

| Control | Effect |
|---|---|
| Block | Ends the connection both ways; neither side can add the other back; the blocked person sees none of your cards or messages. They are not told. |
| Mute | Hides a person's cards and messages from you only. Nothing else changes, and they are not told. |
| Report | A card, message or person. The database resolves the target from what the reporter can actually see, keeps a 400-character copy, accepts one open report per item per person, and writes to the tamper-evident audit chain. Reports survive account deletion as evidence. Only operators can read them. |

You can only block, mute or report people you are connected to, so these calls cannot be used to probe ids.

### Mobile lint

`eslint-config-expo` crashes on ESLint 10, which the rest of the repo uses. The mobile app is linted with the
same `typescript-eslint` rules plus `eslint-plugin-react-hooks`, and a rule stopping it importing server or
database code. The hooks rules found a real bug on first run: the toast function changed identity on every
render, so every toast reloaded the current screen and re-fetched the account.

## Not done yet

The native share extension, passkeys on the phone, push notifications, offline storage and FlashList are planned
for development builds (EAS) and need a domain. Expo Go cannot run custom native code.
