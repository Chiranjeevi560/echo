# Echo for iOS and Android

One Expo codebase for both phones (and a web build used for testing).

## Try it on your phone today

You need the free **Expo Go** app (App Store or Google Play), and your phone on the same Wi-Fi as this Mac.

1. Start the backend so phones on your Wi-Fi can reach it (it uses a throwaway database):

   ```bash
   ECHO_DEV_AUTH=1 ECHO_DEV_LAN=1 npm run dev
   ```

2. In a second terminal, start the app:

   ```bash
   npm run -w @echo/mobile start
   ```

3. Scan the QR code: with the Camera app on iPhone, or inside Expo Go on Android.

Development sign-in only. Anyone on the same Wi-Fi can reach the development server while it runs.
If macOS asks whether Node may accept incoming connections, allow it, or the phone cannot connect.
Drafts open at 9 PM in your country's time.

## Later: store apps

Expo's build service (EAS) makes the iOS and Android apps in the cloud, so this Mac never needs Xcode.
Publishing needs an Apple Developer account and a Google Play account. Passkey sign-in, the share sheet
and the 9 PM notification need a development build and a real domain; they are not in Expo Go.
