# Peppercase Filament

Filament spool stock tracker for Peppercase: shared inventory with login, built mobile-first for an
Android (Samsung) phone, with a desktop version planned.

## Build plan

| Stage | What | Status |
|---|---|---|
| 1 | Inventory database + login (shared team, history, offline) | **Ready to test** |
| 2 | Manual add/remove with Brand → Type → Colour menus (Bambu Lab + common brands preloaded) | Next |
| 3 | Bambu Lab RFID scanning (Android app) | |
| 4 | Minimum stock levels + "need to order" alerts (import from the Peppercase spreadsheet) | |
| 5 | Desktop version (Windows) | |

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

## One-time setup (≈10 minutes)

### 1. Firebase (free, holds the database and logins)

1. Go to <https://console.firebase.google.com> → **Create a project** (e.g. `peppercase-filament`). Analytics not needed.
2. **Build → Authentication → Get started → Email/Password → Enable → Save.**
3. **Build → Firestore Database → Create database** → choose a location near you (e.g. `australia-southeast1`) → *Start in production mode*.
4. In Firestore, open the **Rules** tab, replace everything with the contents of [`firestore.rules`](firestore.rules), **Publish**.
5. **Project settings (gear) → Your apps → Web (`</>`)** → register an app (no hosting needed). Copy the
   `firebaseConfig` values. These aren't secret: the rules above protect the data.

### 2. Put it online (GitHub Pages, free)

1. Create a GitHub repository and push this folder to it.
2. Repository **Settings → Secrets and variables → Actions → Variables**, add: `FB_API_KEY`, `FB_AUTH_DOMAIN`,
   `FB_PROJECT_ID`, `FB_STORAGE_BUCKET`, `FB_MESSAGING_SENDER_ID`, `FB_APP_ID` (values from step 1.5).
3. **Settings → Pages → Source: GitHub Actions.**
4. **Actions → Deploy web app → Run workflow.** The site appears at `https://<user>.github.io/<repo>/`.
5. In Firebase **Authentication → Settings → Authorized domains**, add `<user>.github.io`.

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

Bambu Lab RFID tag format and key derivation (used from stage 3) are from the
[Bambu Research Group RFID Tag Guide](https://github.com/Bambu-Research-Group/RFID-Tag-Guide); colour/variant
reference data from [queengooborg/Bambu-Lab-RFID-Library](https://github.com/queengooborg/Bambu-Lab-RFID-Library).
