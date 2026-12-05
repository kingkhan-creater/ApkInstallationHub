# APKHub — Independent GitHub-Based Android APK Distribution Platform

APKHub is a mobile-first web platform where independent Android developers publish apps directly from their GitHub repositories and GitHub Releases—without uploading APK binaries to a third-party file host.

## Architecture Overview

- **Frontend**: React 19, TypeScript, Tailwind CSS v4, React Router (`src/features/*`, `src/components/*`).
- **Backend**: Express + TypeScript (`src/server/app.ts`) running via `server.ts` on Cloud Run / Node or via `api/index.ts` + `vercel.json` on Vercel Serverless Functions.
- **Database & Auth**:
  - **Firebase Firestore** (`src/lib/firebase.ts`, `src/lib/firestoreStore.ts`, `firestore.rules`, `firebase-blueprint.json`) for real-time persistent catalogs, developer profiles, releases, APK SHA-256 records, and moderation/reports.
  - **Firebase Authentication (Google Sign-In)** for verified developer/admin accounts (`src/features/auth/AuthContext.tsx`).
  - **GitHub OAuth & PAT** (`/api/auth/github/url`, `/auth/github/callback`, `/api/auth/github/pat`) using AES-256-GCM sealed sessions (no raw GitHub tokens persisted in Firestore or browser `localStorage`).
- **Isolated Ads Module**: `src/components/Ads.tsx`.

## Environment Variables

Configure the placeholders documented in `.env.example` (no SQL database variables required):

| Variable | Purpose |
| --- | --- |
| `APP_URL` | Public origin of the hosted app (used for OAuth callbacks & sitemap). |
| `SESSION_SECRET` | 32+ char secret for signing OAuth state & encrypting GitHub tokens in sealed cookies. |
| `GITHUB_CLIENT_ID` | GitHub OAuth App Client ID. |
| `GITHUB_CLIENT_SECRET` | GitHub OAuth App Client Secret. |
| `GITHUB_WEBHOOK_SECRET` | Optional platform-wide fallback webhook secret. |
| `ADMIN_EMAILS` | Comma-separated email addresses granted administrator RBAC role. |
| `VITE_ADS_ENABLED` | Set to `true` to render labeled `Sponsored` ad slots via `src/components/Ads.tsx`. |
| `VITE_ADS_CLIENT_ID` | Ad provider client identifier. |

## GitHub Actions Workflow Templates

CI and Release workflow templates are stored in `docs/workflows/` (`ci.yml`, `release.yml`) so pushing from AI Studio does not require GitHub App `workflows` permission. To activate them on GitHub Actions, copy them into `.github/workflows/` directly inside your GitHub repository.

## GitHub OAuth & Webhook Setup

1. Create a GitHub OAuth App at <https://github.com/settings/developers>.
2. Set the Authorization Callback URL to `<APP_URL>/auth/github/callback`.
3. Configure `GITHUB_CLIENT_ID` and `GITHUB_CLIENT_SECRET` in Secrets / Vercel Environment Variables.
4. For automatic release indexing on any connected repository, add a repository Webhook:
   - **Payload URL**: `<APP_URL>/api/webhooks/github`
   - **Content type**: `application/json`
   - **Events**: Select **Releases**
   - **Secret**: Set a matching secret in `GITHUB_WEBHOOK_SECRET`.

## Vercel Deployment

1. Push the repository to GitHub.
2. Import the repository in Vercel (Framework Preset: **Vite**, Build Command: `npm run build`, Output Directory: `dist`, Node.js: `22.x`).
3. Set `APP_URL`, `SESSION_SECRET`, `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET`, `GITHUB_WEBHOOK_SECRET`, and `ADMIN_EMAILS` in Vercel Environment Variables (zero database setup needed—Firestore config is already bundled).
4. Add your Vercel domain (e.g. `apk-installation-hub.vercel.app`) to **Firebase Console → Authentication → Settings → Authorized domains** so Google Sign-In works on Vercel.

## Verification & Development Commands

```bash
npm run dev        # Start Express + Vite dev server on port 3000
npm run lint       # Run TypeScript type check
npm run typecheck  # Run TypeScript type check
npm test           # Run Vitest unit & Firestore rules test suite
npm run build      # Build production serverless bundle (api/_app.mjs) + Vite frontend (dist/)
npm start          # Run production Express server
```

## SHA-256 Verification & Android Installation Policy

- APKHub stores per-release `apk_file_sha256` checksums (and separates `signing_certificate_sha256` fingerprints) across every historical release without overwriting older records.
- Users install original developer-signed APKs via Android's standard package installer. **Google Play Protect must remain enabled.**
