# Deploying RelayDesk (Firebase or Self-Hosted PocketBase)

RelayDesk ships as a single codebase supporting two backends chosen via `BACKEND_PROVIDER`:

| Mode | Best For | Hosting Footprint |
| --- | --- | --- |
| **`firebase`** (default) | Zero-ops / free Spark tier using Google Sign-In, Firestore & Firebase Storage | Cloud Run, Render, Railway, or any Node host |
| **`pocketbase`** | Sovereign / non-US / zero-Google self-hosting (e.g. LunaNode Canada, Hetzner, on-prem) | 2 Docker containers (~150 MB RAM total) |

---

## Option A: Self-Hosted Sovereign Deployment (PocketBase + Docker)

Runs completely off Google/US clouds—email & password login, SQLite database, local attachment storage (or S3 backups in PocketBase Settings).

### 1. Configure `.env`
```bash
cp .env.example .env
```
Set at minimum:
```env
BACKEND_PROVIDER=pocketbase
OPERATOR_EMAIL=you@yourdomain.ca
```
*(Optional: add `GITHUB_TOKEN`, `GITHUB_WEBHOOK_SECRET`, or `GEMINI_API_KEY` if you want GitHub sync or AI triage.)*

### 2. Start the containers
```bash
docker compose up -d --build
```
RelayDesk runs on port `3000` (put Caddy or Nginx in front of port `3000` for HTTPS). PocketBase is proxied privately inside the app at `/pb`.

### 3. One-time PocketBase setup (2 minutes)
1. Open `https://your-domain.ca/pb/_/` (or `http://localhost:3000/pb/_/`) and create your PocketBase superuser account.
2. Open **Collections → `users` → Edit collection** and add a text field named **`role`** (optional, default empty).
3. Go to **Settings → Import collections**, upload `pocketbase/pb_schema.json`, and click **Review & Import** (keeping the existing `users` collection intact).
4. Register your operator account in the RelayDesk sign-up screen using the exact email from `OPERATOR_EMAIL`, then in PocketBase **Collections → `users`**, set that user's `role` field to **`admin`**.
5. Optional: Under PocketBase **Settings → Backups** and **Settings → Files storage**, point backups/files to your Canadian S3 bucket (e.g., LunaNode Object Storage).

---

## Option B: Firebase Deployment (Spark / Blaze)

1. Set `BACKEND_PROVIDER=firebase` (the default) and populate `VITE_FIREBASE_*` and `OPERATOR_EMAIL` in your host's environment variables.
2. Add your production domain under **Firebase Console → Authentication → Settings → Authorized domains**.
3. Deploy `firestore.rules` and `storage.rules` via Firebase CLI:
   ```bash
   firebase deploy --only firestore:rules,storage
   ```
4. Build & start (`npm run build && NODE_ENV=production npm start`) or run the included `Dockerfile`.
