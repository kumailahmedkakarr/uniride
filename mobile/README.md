# URS mobile (Android & iOS)

Expo / React Native app for University Ride Sharing. It uses the **same Supabase
project and database functions** as the web app, so prices, seats, OTPs and
permissions are enforced by the server — the app holds only the public anon key
and the user's session.

## Screens
| Tab / screen | What it does |
|---|---|
| **Ride now** | Pickup from real GPS / preset / map pin, destination, seats, vehicle, payment → server quote with riders-online count → request → live "finding a rider" with cancel → opens the ride when accepted |
| **My rides** | All bookings (on-demand and scheduled), live trips highlighted |
| **Drive** | Go online/offline with an approved vehicle, real location streamed every ~20 s, nearby requests in real time, one-tap accept (first accept wins, enforced by the DB) |
| **Alerts** | Realtime notifications, mark read, tap to open the ride |
| **Profile** | Verification / licence / provider status, SOS, links to the full web dashboard, sign out |
| Ride (passenger) | Live map with the rider's real GPS, pickup & drop-off codes, rider details, call, cancel before pickup, rate, pay online (opens web), SOS |
| Trip controls (rider) | Live location sharing, navigate to pickup, OTP pickup/drop-off, cash confirmation, no-show, cancel before pickup, finish ride, SOS |

Registration (CNIC/CMS verification with server-side encryption), document uploads,
vehicle registration, commission/wallet and online payment pages open in the web app.

## Setup
```bash
cd mobile
npm install
cp .env.example .env      # EXPO_PUBLIC_SUPABASE_URL, EXPO_PUBLIC_SUPABASE_ANON_KEY, EXPO_PUBLIC_WEB_URL
npx expo start            # scan the QR code with a development build
```
The app uses native modules (maps, location), so use a **development build**
rather than Expo Go:
```bash
npx eas-cli@latest build --profile development --platform android   # or ios
```

## Release builds
```bash
npx eas-cli@latest build --profile preview --platform android      # installable APK for pilot testers
npx eas-cli@latest build --profile production --platform all       # Play Store / App Store
npx eas-cli@latest submit --platform android|ios
```
Requirements: an Expo account; Google Play Console and/or Apple Developer accounts
for store releases; `GOOGLE_MAPS_ANDROID_API_KEY` (Google Cloud → Maps SDK for Android,
restricted to package `pk.edu.urs.app`) set as an EAS secret. iOS uses Apple Maps (no key).
Change `bundleIdentifier` / `package` in `app.config.ts` to your organisation's IDs before the first store build.

## Checks
```bash
npm run typecheck
npx expo export --platform android --platform ios   # compiles both JS bundles
```
