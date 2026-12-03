# Echo on your Android phone: development build with EAS

This Mac has no Android SDK, so the APK is built in Expo's cloud (EAS Build, free tier) and installed on the phone
from a link. You do this once; after that, code changes reach the phone over Wi-Fi from the Mac, with no rebuild,
until something native changes (a new native package, `app.config.ts`, `plugins/`).

What the development build has that Expo Go does not: encrypted SQLite (SQLCipher) for the offline outbox, the
Android share target (Share → Echo), the fingerprint step-up, notifications and the 9 PM reminder.

## Once: an Expo account and the project

Only you can do these two steps: they create an account and accept Expo's terms.

1. Make a free account at expo.dev (any email). Then, in a terminal at the repository root:

   ```bash
   npx eas-cli@latest login
   ```

2. Link the app to an EAS project. This prints a project id (a UUID):

   ```bash
   cd apps/mobile && npx eas-cli@latest init --non-interactive --force
   ```

   `app.config.ts` reads the id from `EAS_PROJECT_ID` (see `apps/mobile/.env.example`). Store it for the cloud
   build and for your Mac, replacing `<id>` with the printed id:

   ```bash
   cd apps/mobile && npx eas-cli@latest env:create --name EAS_PROJECT_ID --value <id> --environment development --visibility plaintext --non-interactive
   ```

   ```bash
   echo 'EAS_PROJECT_ID=<id>' >> apps/mobile/.env
   ```

   `apps/mobile/.env` is git-ignored. The id is not a secret, but it is yours, so it stays out of the repository.

## Build the APK (about 10 to 25 minutes in the free queue)

```bash
cd apps/mobile && npx eas-cli@latest build --profile development --platform android
```

The `development` profile (`apps/mobile/eas.json`) makes a debug APK with the development client, distributed
internally (no Play Store). When it finishes, the terminal shows a link and a QR code.

## Install it on the phone

1. Open the link on the phone (scan the QR code with the camera), tap **Install**, then download the APK.
2. Android asks to allow installs from your browser: **Settings → Allow from this source**, then go back and
   install. Play Protect may warn that the app is unknown to it; choose **Install anyway** (it is your own build).
3. Open **Echo**. It shows the development launcher, waiting for the Mac.

## Run it against the Mac

The phone and the Mac must be on the same Wi-Fi. Two terminals at the repository root:

```bash
npm run dev:phone
```

```bash
cd apps/mobile && npx expo start --dev-client
```

The first starts the API with development sign-in on port 3000 (data is deleted when you stop it). The second
starts the bundler; in the Echo launcher on the phone, tap the server it lists (or scan the QR code it prints).
If the phone cannot find it, check both are on the same network and that the Mac's firewall lets Node accept
incoming connections.

## Phone test steps

Tick each one; note anything that feels wrong. Steps 1 to 7 match the Maestro flows in `apps/mobile/.maestro`
(you can run those instead with `maestro test apps/mobile/.maestro` once Maestro is installed).

1. **Sign up** (flow 01): sign in with a new handle, accept the terms, choose **Essential only** or **Choose**.
   Nothing is preselected and you cannot skip the choice.
2. **Offline outbox** (flow 02): turn on airplane mode, save a link in **Log**. It shows as waiting. Turn airplane
   mode off: within 30 seconds it is sent and the waiting note goes away. Kill and reopen the app while offline
   first, to check the queued link survives a restart.
3. **Share target** (flow 03): in Chrome or YouTube, **Share → Echo**. Echo opens and asks **Save to your log?**;
   only **Save** saves it.
4. **Fingerprint before deletion** (flow 04): **You → Delete account**. Android asks for your fingerprint, face or
   PIN first; cancelling changes nothing. (Do not finish the deletion unless you mean to.)
5. **9 PM reminder** (flow 05): turn the reminder on in **You**; Android asks for notification permission only now.
6. **Cold start** (flow 06): close Echo fully, reopen it; it opens signed in, and fast.
7. **Ghost Mode drops shares** (flow 07): turn on **Ghost**, share a link to Echo: it says the share was not saved.
8. **A session that expires leaves nothing behind** (the fix for review finding 1). Sign in as `a_test`, turn on
   airplane mode, save a link. In a browser on the Mac, sign out `a_test` everywhere by stopping `npm run dev:phone`
   (its data is deleted) and starting it again. Turn airplane mode off: Echo returns to sign-in. Sign in as
   `b_test`: **Log** must not show `a_test`'s link, and while offline **Tonight** must not show `a_test`'s drafts.
9. **200% text and dark mode**: Android **Settings → Display → Font size** to the largest, and dark theme on.
   Every screen still reads and nothing is cut off.
10. **TalkBack**: turn on TalkBack and go through Tonight, Log and You; every control is announced with a name.

Write the results (pass or the problem) back to the session, or in `docs/WORK_LOG.md`.

## When to rebuild

Only after a change to native code or config: a new package with native code, `app.config.ts`, `eas.json`, or
anything in `apps/mobile/plugins/`. JavaScript changes arrive over Wi-Fi without a rebuild.
