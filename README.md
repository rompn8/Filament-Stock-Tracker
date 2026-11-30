# Peppercase Filament

Filament spool stock tracker for Peppercase: shared inventory with login, built mobile-first for an
Android (Samsung) phone, with a desktop version planned.

## Build plan

| Stage | What | Status |
|---|---|---|
| 1 | Inventory database + login (shared team, history, offline) | Done ✅ |
| 2 | Manual add/remove with Brand → Material → Type → Colour menus | Done ✅ |
| 3 | Bambu Lab RFID scanning (Android app) | Done ✅ |
| 4 | Minimum stock levels + "need to order" alerts (import from the Peppercase spreadsheet) | Done ✅ |
| 5 | Desktop version (Windows) | **Ready to test** |

Each stage is tested on the phone before the next one starts.

## What stage 1 does

- Email + password accounts, with email verification and password reset.
- One shared inventory per team. The owner adds a partner's email under **Team**; the partner creates an
  account with that email and sees the same stock, updating live on both phones.
- Stock list grouped by brand and type, split into **Peppercase** (business) and **Personal**, with search.
- −/+ on every spool; adding the same filament again adds to the existing line instead of duplicating it.
- History of every change: who, when, how many.
- Works offline (e.g. in a workshop with poor signal) and syncs when back online.
- Installable to the phone home screen (Chrome menu → *Add to Home screen* / *Install app*).
- Security rules: only signed-in, email-verified team members can read or change the stock; history is append-only.

## What stage 2 adds

- **Add / Remove** button opens Brand → Type → Colour menus, then an Add or Remove screen with Peppercase/Personal and a quantity.
- Menus go **Brand → Material → Type → Colour** (e.g. Bambu Lab → PLA → Basic → Jade White).
- Bambu Lab: 50 lines, 342 colours with product codes, from Bambu Studio's official list, grouped like the Bambu store.
- 15 other brands with their real lines, colour names and swatches from the Open Filament Database, plus extra Siddament
  colours from siddament.com.au (discontinued colours are left out).
- **New brand / type / colour** anywhere in the menus; saved for the whole team.
- Search a colour by name or Bambu code from the first screen (e.g. "jade white" or "10100").
- Recent brand + type shortcuts, "in stock" badges on colours, and a confirmation message after each change.

Rebuild the menus with `tools/build_catalog.py` (sources and usage are in its header).

## Label photo scanning (Android app)

- Scan tab → **Label photo**: take a photo of a box or spool label; Google ML Kit reads barcodes and text on the phone
  (`android/.../LabelReaderPlugin.java`), and `src/native/labelMatch.ts` identifies the filament from, in order: a code
  the team taught it, a retail barcode (EAN), Bambu's printed SKU (`A00-B9-…`, same colour code as the RFID tag),
  Bambu's 5-digit filament code, brand article numbers (Siddament `7.004`, `C28`), then brand/type/colour words.
- Anything not identified exactly is confirmed once (pick from the likely options or the full menus) and remembered
  for that label's barcode/code for the whole team. Tests: `npx tsx tests/label.test.mts` (the user's real labels).

## What stage 5 adds (Windows app)

- `desktop/`: an [Electron](https://www.electronjs.org) shell that opens the published web app in its own window, with
  Start-menu/desktop shortcuts and a remembered window size. Because it loads the live site it updates itself; the
  installer only changes when `desktop/` does. Works offline after the first load (service worker cache).
- Google sign-in opens in the normal browser (Google blocks sign-in inside embedded apps): the app listens on a random
  localhost port, the browser page (`?desktop-login=<port>&state=<random>`) signs in and redirects back with the Google
  ID token, and the app signs in to Firebase with it.
- GitHub Actions builds the installer on Windows (`.github/workflows/windows.yml`) and publishes it as the `windows`
  release. Test locally: `cd desktop && npm i && PEPPERCASE_URL=http://localhost:5173/ npm start`, or
  `xvfb-run -a node tests/desktop-e2e.mjs` with the dev server and emulators running.

## What stage 4 adds

- **Minimum to keep** and **On order** on every filament (tap it on the Stock tab).
- Stock list shows **Out** / **Low** / min / on order, plus a banner when anything is below minimum.
- **Order** tab (with a badge): what to order to get back to each minimum, net of what's already ordered; **Ordered**
  moves it to "On order", **Arrived** adds it to stock. **Share list** sends a text order list (or copies it).
- Removing a spool (button, menus or scan) that takes a colour below its minimum shows an alert straight away.
- **Team → Import spreadsheet** reads the Peppercase inventory .xlsx (Colour / Current Stock / Order Quantity / Wishlist),
  previews every change, then *sets* stock to the sheet's numbers. Colours in the 24-colour Peppercase range
  (`src/peppercase.ts`) get the minimum; Siddament Matte PLA Pure White gets minimum 5.

## What stage 3 adds (Android app)

- The same app packaged for Android with [Capacitor](https://capacitorjs.com) (`android/`), plus a **Scan** tab.
- Tap a Bambu Lab spool's tag: the app derives the tag's keys from its UID (HKDF-SHA256, per the
  [Bambu Research Group](https://github.com/Bambu-Research-Group/RFID-Tag-Guide)), reads sectors 0–4 and decodes
  material, colour code, colour, weight and the spool's unique tray UID (`android/.../BambuNfcPlugin.java`,
  `src/native/bambuTag.ts`).
- Matches 7,622 of 7,653 real tag dumps in the public library to the right colour (`npx tsx tests/tags.test.mts <library>`).
- Each physical spool is remembered by its tray UID: a new spool defaults to **Add**, one already in stock to
  **Remove (going into use)**. Scanning continues for the next spool.
- "Wrong colour or type?" corrections are saved for the team and reused for that tag code.
- Native Google sign-in in the app (Google blocks web sign-in inside apps).
- GitHub Actions builds the APK on every push (`.github/workflows/android.yml`) and publishes it as the `android` release.

The APK is signed with `android/app/peppercase.keystore` (committed on purpose so every build updates the installed app
and the Google sign-in fingerprint stays the same). SHA-1: `EB:37:C5:AF:6C:7F:2A:A1:C0:AA:4B:E2:44:95:C7:C1:19:7F:F4:BA`.

Test the scan flow in a browser: `npm run dev:emu`, open `http://localhost:5173/?fakenfc`, then
`node tests/scan-e2e.mjs <library>` (feeds real tag dumps through a development-only fake reader).

## Google Play (private internal testing)

1. GitHub → Settings → Secrets and variables → Actions: add `PLAY_UPLOAD_PASSWORD` and `PLAY_UPLOAD_KEYSTORE_B64`
   (the private upload key; never commit it). The next push publishes `peppercase-filament.aab` in the `play` release.
2. Play Console → Create app → Testing → Internal testing → add testers' emails → Create new release → upload the `.aab`
   (accept Play App Signing) → Save → Review → Start rollout. Share the opt-in link with the testers.
3. Play Console → Test and release → App integrity → copy the **App signing key SHA-1** → Firebase → Project settings →
   Android app → Add fingerprint (needed for Google sign-in in the Play build).
4. Uninstall the side-loaded APK before installing from Play (different signing key).
5. Optional: add `FIREBASE_SERVICE_ACCOUNT` (Firebase → Project settings → Service accounts → Generate new private key)
   so `firestore.rules` is published automatically by `.github/workflows/firestore-rules.yml`.

Privacy policy: https://rompn8.github.io/Filament-Stock-Tracker/privacy.html

## One-time setup (≈10 minutes)

### 1. Firebase (free, holds the database and logins)

1. Go to <https://console.firebase.google.com> → **Create a project** (e.g. `peppercase-filament`). Analytics not needed.
2. **Build → Authentication → Get started → Email/Password → Enable → Save.**
3. **Build → Firestore Database → Create database** → choose a location near you (e.g. `australia-southeast1`) → *Start in production mode*.
4. In Firestore, open the **Rules** tab, replace everything with the contents of [`firestore.rules`](firestore.rules), **Publish**.
5. **Project settings (gear) → Your apps → Web (`</>`)** → register an app (no hosting needed). Put the
   `firebaseConfig` values in `.env.production`. They aren't secret: the rules above protect the data.

### 2. Put it online (GitHub Pages, free)

1. Create a GitHub repository and push this folder to it.
2. **Settings → Pages → Source: GitHub Actions.**
3. **Actions → Deploy web app → Run workflow.** The site appears at `https://<user>.github.io/<repo>/`.
4. In Firebase **Authentication → Settings → Authorized domains**, add `<user>.github.io`.

Open that address in Chrome on the phone, sign up, then use **⋮ → Add to Home screen**.

## Developing

```bash
npm install
npm run emulators      # local Firebase (auth + database), no account needed
npm run dev:emu        # app against the emulators, http://localhost:5173
npm run test:rules     # security rules tests (emulators must be running)
node tests/e2e.mjs     # phone-sized end-to-end test (emulators + dev:emu running)
```

For a real project, copy `.env.example` to `.env.local`, fill it in, and run `npm run dev` or `npm run build`.

## Data model (Firestore)

```
teams/{teamId}                 name, ownerUid, ownerEmail, memberEmails[]
teams/{teamId}/items/{itemId}  pool (business|personal), brand, material, color, colorHex, qty, minQty, notes
teams/{teamId}/log/{entryId}   itemId, label, pool, colorHex, delta, source (manual|rfid|import), by, at
```

`itemId` is derived from pool + brand + type + colour, so the same filament is always one line.

## Credits

Filament ranges for brands other than Bambu Lab come from the
[Open Filament Database](https://github.com/OpenFilamentCollective/open-filament-database) (MIT). Bambu Lab colours
and product codes come from [Bambu Studio](https://github.com/bambulab/BambuStudio)'s filament colour list.
Bambu Lab RFID tag format and key derivation (used from stage 3) are from the
[Bambu Research Group RFID Tag Guide](https://github.com/Bambu-Research-Group/RFID-Tag-Guide); colour/variant
reference data from [queengooborg/Bambu-Lab-RFID-Library](https://github.com/queengooborg/Bambu-Lab-RFID-Library).
