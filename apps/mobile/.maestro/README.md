# Maestro flows (D11-10)

Written here, run on real phones by the product owner. They need a development build of Echo installed (not
Expo Go: the share extension, SQLCipher, biometrics and notifications are native), and the API running on the Mac
with `ECHO_DEV_AUTH=1 npm run dev:phone`.

```bash
maestro test apps/mobile/.maestro
```

One flow at a time: `maestro test apps/mobile/.maestro/02-offline-outbox.yaml`. `HANDLE` can be overridden with
`-e HANDLE=someone_new`. Flows that need something only a person can do (Face ID, the system share sheet) say so
and stop at that point with `takeScreenshot`, so the result is still recorded.
