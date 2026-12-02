# Step 1: accounts, domain and hosting

Owner: the product owner. These need your identity and payment, so Claude cannot do them. Claude prepares
everything in the repository that does not need them (Wave 2B: `app.config.ts`, `eas.json`, the share extensions)
and finishes the setup once each item exists. Items marked *verify* were not checked against the provider today.

| # | What | Cost | You do | Then Claude does |
|---|---|---|---|---|
| 1 | Apple Developer Program | US$99 a year | Enroll at developer.apple.com/programs with your Apple ID. As an individual, your own name is shown on the App Store; as an organization you need a D-U-N-S number | Registers `app.echo.mobile`, the App Group, passkey and Universal Link entitlements through EAS |
| 2 | Google Play Console | US$25 once | Sign up at play.google.com/console and verify your identity. New personal accounts must run a closed test with a group of testers for two weeks before going public (*verify* the current numbers) | Prepares the Android build, the Data Safety form and the permission declarations |
| 3 | Expo account | Free tier | Already signed in on this Mac | Links the project to EAS and runs development builds. The free tier has a monthly build limit (*verify*) |
| 4 | Domain | About US$10–20 a year; `.app` names may be premium | Choose and buy a name. `echo.app` is probably taken or premium; check availability. `.app` requires HTTPS everywhere, which Echo already does | DNS records, DNSSEC, mail records that block spoofing, passkey and Universal Link files |
| 5 | Hosting for the API | Free tier first | Create the account Claude names after comparing free tiers (*verify*: sleep on idle, Postgres 17 support, storage limits) | Deploys the API, database migrations, backups and health checks |
| 6 | Android test phone | Any recent Android | Borrow or buy one, or use a cloud device service | Tests Android capture and sharing on it |

Order: 4 and 5 first (the app needs a public address before passkeys and phone sign-in can work), then 1 and 2.
ADR 0006 records that these costs conflict with the "$0 a month" rule; free tiers cover hosting, nothing covers the
store fees.
