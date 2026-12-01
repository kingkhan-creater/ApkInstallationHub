# APKHub — Professional GitHub-Based Android APK Distribution Platform
## Complete Product, UI/UX, Backend, Security, GitHub Integration & Deployment Specification

> **Document purpose:** This is the authoritative implementation prompt for the coding agent.
> Build the application according to this document. Do not replace required architecture or
> security rules with shortcuts without explicitly documenting the reason.

---

# 1. Product Overview

Build a professional, mobile-first web application where independent/new Android developers can publish their **unpublished Google Play Store apps** by connecting their GitHub repositories and GitHub Releases.

Developers should not need to upload APK binaries to our own server.

The platform should:

1. Let developers sign in with GitHub.
2. Let developers connect/select a GitHub repository.
3. Read GitHub Releases and APK assets.
4. Let developers create a public app listing.
5. Automatically/manual-sync releases from GitHub.
6. Let users browse, search and view app pages without creating an account.
7. Let users download the original APK directly from the developer's GitHub Release asset.
8. Show release information, APK size, version, release notes and SHA-256 checksum.
9. Provide developer profiles.
10. Provide reporting, moderation and admin controls.
11. Provide secure GitHub OAuth/webhook integration.
12. Be SEO-friendly and fast.
13. Be designed so a future native Kotlin Android companion app can consume the same backend/API.
14. Keep Android signing identity stable if an Android companion app is ever built.

The platform is **not** a replacement for Google Play Store and must not claim that it provides Play Store-level distribution or security guarantees.

---

# 2. Critical Android Installation Rule

The website must NOT instruct users to disable Google Play Protect.

Play Protect should remain enabled.

The website may explain that Android can require the user to allow installation from the browser/file manager/source used to open the APK. The exact Android UI varies by Android version and manufacturer.

The platform must never:

- instruct users to permanently disable Play Protect;
- bypass Android's package installer;
- attempt silent installation;
- modify APKs to bypass security;
- re-sign developer APKs;
- claim that SHA-256 bypasses Android security.

Normal flow:

```text
User opens app page
        ↓
User taps Download APK
        ↓
Original GitHub Release APK downloads
        ↓
Android package installer handles installation
        ↓
User confirms installation according to Android settings
```

---

# 3. Signing Keys and SHA-256 — NON-NEGOTIABLE

There are two different concepts and the implementation must not confuse them.

## 3.1 APK file SHA-256

For every indexed APK release asset, calculate/store a SHA-256 hash of the exact APK bytes whenever the platform has access to those bytes.

Display it as:

```text
SHA-256
xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx
```

This is a file integrity checksum.

It must NOT be treated as a private secret.

If the APK is updated, its SHA-256 file checksum will normally change. Therefore:

- never overwrite the old release checksum;
- store SHA-256 per release/asset;
- preserve historical checksums;
- show the checksum belonging to the selected APK version.

Example:

```text
v1.0.0 → SHA-256 A
v1.1.0 → SHA-256 B
v1.2.0 → SHA-256 C
```

## 3.2 Android signing certificate SHA-256

If the platform later needs to display an APK signing-certificate SHA-256 fingerprint, store it separately from the APK file checksum.

Do NOT call both fields simply `sha256`.

Use explicit database names such as:

```text
apk_file_sha256
signing_certificate_sha256
```

The signing certificate fingerprint may remain stable across compatible app updates if the developer uses the same signing identity.

The platform must NEVER request or store a developer's private Android signing key.

---

# 4. Android Keystore Rule for Any Future Native Android App

The primary product is a web application.

However, if/when the project includes a native Android companion app, the coding agent MUST follow these rules:

1. Create the Android signing keystore exactly once.
2. Use the filename:

```text
app-release.keystore
```

3. The keystore password must be:

```text
khanioo
```

4. The password must never be changed.
5. The signing alias/password must be documented securely as project configuration.
6. Never generate a replacement keystore for an existing Android application.
7. Never delete or overwrite the original keystore.
8. The signing certificate SHA-256 fingerprint must be generated and recorded immediately after the first successful signing.
9. The same keystore must be used for all future releases of that Android companion app.
10. The signing SHA-256 fingerprint must remain stable across future app versions.
11. The agent must report the SHA-256 signing certificate fingerprint to the project owner after the first successful Android release build.
12. CI/CD must use the same signing identity for every future Android build.
13. If the keystore is missing, the agent must STOP and report the problem rather than generating a new signing key.

> IMPORTANT: The private keystore must never be exposed publicly in GitHub. If CI needs it, store the keystore/password as protected GitHub Actions secrets or equivalent secure CI storage. The password specified above is a project requirement, but it must not be printed into public logs.

For the current web-only MVP, do NOT create a meaningless Android keystore just because this document contains the rule. Only create it when a native Android application is actually part of the build.

---

# 5. Recommended Technology Stack

Use a production-quality TypeScript stack.

## Frontend

- Next.js
- TypeScript
- React
- Tailwind CSS
- shadcn/ui or equivalent accessible component system
- Responsive/mobile-first design

## Backend

Use Next.js server-side functionality/API routes or a clearly separated service layer.

## Database

PostgreSQL.

Recommended:

- Supabase PostgreSQL, or
- another managed PostgreSQL provider.

## Authentication

Primary:

- GitHub OAuth for developers.

Optional later:

- email/social authentication for normal users.

Public users do NOT need accounts to download APKs.

## GitHub Integration

Use GitHub's official API and webhooks.

Support:

- OAuth
- repositories
- releases
- release assets
- webhook events
- repository metadata

## Storage

Do not store APK binaries by default.

Store metadata and links.

Optional storage may be used for:

- app icons
- screenshots
- developer avatars
- platform-owned assets.

---

# 6. Product Architecture

```text
                    ┌─────────────────────────┐
                    │       Public Web        │
                    │ Home / Explore / Apps   │
                    └────────────┬────────────┘
                                 │
                                 ▼
                    ┌─────────────────────────┐
                    │       Web Backend       │
                    │ API / Auth / Validation │
                    └────────────┬────────────┘
                                 │
               ┌─────────────────┼─────────────────┐
               ▼                 ▼                 ▼
        ┌────────────┐   ┌──────────────┐   ┌──────────────┐
        │ PostgreSQL │   │ GitHub API   │   │ Admin Panel  │
        └────────────┘   │ + Webhooks   │   └──────────────┘
                         └──────┬───────┘
                                │
                                ▼
                         GitHub Releases
                                │
                                ▼
                              APK
```

---

# 7. Main User Types

## 7.1 Visitor

Can:

- browse apps;
- search;
- filter;
- view app details;
- view releases;
- view developers;
- download APKs;
- report an app.

No account required.

## 7.2 Developer

Can:

- sign in with GitHub;
- create app listings;
- connect repositories;
- sync releases;
- publish/unpublish apps;
- edit app information;
- view download analytics;
- manage screenshots;
- manage categories/tags;
- view release history.

## 7.3 Administrator

Can:

- manage users;
- manage developers;
- review apps;
- approve/reject/hide apps;
- manage reports;
- manage categories;
- feature apps;
- inspect release metadata;
- suspend developers;
- view audit logs;
- manage platform settings.

---

# 8. Public Website Screens

## 8.1 Home

Sections:

- Header/navigation
- Hero
- Search
- Categories
- New Releases
- Recently Updated
- Popular Apps
- Featured Developers
- CTA for developers
- Footer

Hero copy direction:

```text
Discover Android apps from independent developers.
```

Primary actions:

```text
Explore Apps
Publish Your App
```

Do not make the design look like a generic template marketplace.

---

## 8.2 Explore Apps

Features:

- search;
- category filter;
- tags;
- sort by newest;
- sort by recently updated;
- sort by popularity;
- pagination/infinite loading.

App cards show:

- icon;
- app name;
- developer;
- short description;
- latest version;
- category;
- download count;
- verification status.

---

## 8.3 Search

Search:

- app name;
- description;
- developer name;
- tags;
- package name.

Provide:

- empty state;
- no-results state;
- loading state;
- error state.

---

## 8.4 App Detail

Professional layout:

```text
[App Icon]

App Name
Short description
By Developer

[ Download Latest APK ]

Latest Version: 1.4.2
Released: date
APK Size: 28.4 MB

Verified status

Screenshots

About this app
...

What's New
...

APK Information
Package Name
Version
Version Code
Architecture
Minimum Android
Target Android
APK SHA-256

Release History
v1.4.2
v1.4.1
v1.4.0

Developer
...

GitHub Repository
...

Report this app
```

Download CTA must be prominent.

---

# 9. APK Download Flow

The platform must link to the exact GitHub Release asset.

Do not silently redirect to an arbitrary file.

Before download, show:

- app name;
- version;
- release date;
- file name;
- APK size;
- source: GitHub Release;
- APK SHA-256 when available.

Example:

```text
Download My App

Version 1.4.2
File: app-release.apk
Size: 28.4 MB
Source: GitHub Release

SHA-256:
xxxxxxxx...

[Download APK]
```

The download URL must be generated/validated from trusted GitHub release metadata.

---

# 10. Developer Onboarding

## Screen: Continue with GitHub

Explain:

```text
Connect GitHub to publish apps from your repositories and releases.
```

Button:

```text
Continue with GitHub
```

Request only the minimum OAuth scopes required.

Never request excessive permissions.

---

# 11. Add App Flow

Step 1:

```text
Select GitHub Repository
```

Show repositories accessible to the developer.

Step 2:

```text
Select Release / Detect Releases
```

Automatically retrieve releases.

Step 3:

```text
App Information
```

Fields:

- app name;
- short description;
- full description;
- package name;
- category;
- tags;
- website;
- privacy policy;
- support URL.

Step 4:

```text
Media
```

- app icon;
- screenshots.

Step 5:

```text
Preview
```

Show exactly what users will see.

Step 6:

```text
Publish
```

---

# 12. GitHub Release Sync

Implement two methods.

## 12.1 Automatic webhook

When a connected repository receives:

- release published;
- release edited;
- release deleted;

the backend should process the event.

Flow:

```text
GitHub Release
      ↓
Webhook
      ↓
Signature verification
      ↓
Queue/process event
      ↓
Fetch release
      ↓
Find APK assets
      ↓
Validate metadata
      ↓
Update database
```

## 12.2 Manual sync

Developer dashboard must have:

```text
Sync GitHub Releases
```

This is the fallback if webhook delivery fails.

---

# 13. APK Asset Rules

Accept common APK filenames.

Prefer:

```text
.apk
```

Ignore:

- `.aab` for direct APK download;
- source archives;
- unrelated binaries;
- debug symbols;
- mapping files.

If multiple APKs exist, display variants clearly:

```text
Universal APK
ARM64 APK
ARMv7 APK
x86_64 APK
```

Do not pretend one variant supports every device.

---

# 14. Release Data Model

Each release must preserve historical data.

Never overwrite historical releases merely because a newer release exists.

Required fields:

```text
id
app_id
github_release_id
tag_name
release_name
release_notes
published_at
created_at
github_release_url
is_prerelease
is_draft
```

APK asset:

```text
id
release_id
github_asset_id
file_name
download_url
size_bytes
content_type
apk_file_sha256
package_name
version_name
version_code
min_sdk
target_sdk
architecture
created_at
updated_at
```

---

# 15. Database Tables

Minimum schema:

```text
users
developers
github_accounts
apps
app_repositories
releases
apk_assets
app_screenshots
categories
tags
app_tags
downloads
reports
app_verifications
developer_verifications
audit_logs
notifications
featured_apps
```

Use foreign keys.

Use unique constraints for GitHub IDs.

Examples:

```text
github_account.github_user_id UNIQUE
app_repository.github_repository_id UNIQUE
release.github_release_id UNIQUE
apk_asset.github_asset_id UNIQUE
```

---

# 16. Download Analytics

Do not count every raw HTTP hit as a genuine download.

Track platform download-click events separately.

Possible event:

```text
download_clicked
```

Store:

- app ID;
- release ID;
- asset ID;
- timestamp;
- anonymized/rate-limited request metadata where legally appropriate.

Respect privacy laws and do not collect unnecessary personal information.

---

# 17. Verification System

Use clear badges.

## GitHub Connected

GitHub account successfully connected.

## Repository Verified

The connected GitHub identity has access to the repository.

## Platform Reviewed

An administrator manually reviewed the listing.

Never use wording such as:

```text
100% Safe
Virus Free
Guaranteed Secure
```

unless the platform has actually performed and can substantiate such testing.

---

# 18. Security Requirements

Implement:

- HTTPS;
- secure cookies;
- CSRF protection where applicable;
- GitHub webhook signature verification;
- OAuth state validation;
- rate limiting;
- server-side authorization;
- input validation;
- output escaping;
- SQL parameterization/ORM;
- secure secret storage;
- audit logging;
- abuse reporting;
- admin RBAC.

Never trust:

- GitHub webhook payloads without signature verification;
- client-provided download counts;
- client-provided developer IDs;
- client-provided admin flags;
- arbitrary APK URLs.

---

# 19. GitHub Webhook Security

Store a webhook secret.

For every webhook:

1. Read raw request body.
2. Verify GitHub signature.
3. Reject invalid signatures.
4. Process only supported event types.
5. Make processing idempotent.

Never accept a webhook just because it contains a repository ID.

---

# 20. Admin Panel

Dashboard:

```text
Total Apps
Active Developers
Downloads
Pending Reviews
Open Reports
Recent Releases
```

Apps:

- search;
- filter;
- review;
- hide;
- unpublish;
- feature;
- delete listing.

Reports:

```text
Report reason
Reporter
App
Developer
Created
Status
Admin notes
```

Audit log must record important admin actions.

---

# 21. Reporting

Users can report:

- malware/suspicious APK;
- fake application;
- copyright violation;
- scam;
- broken APK;
- misleading information;
- other.

After submission:

```text
Thanks. Your report has been received.
```

Do not expose reporter personal information to developers.

---

# 22. SEO

Every public app should have a unique SEO page.

Use:

- title;
- description;
- Open Graph metadata;
- canonical URL;
- structured metadata where appropriate;
- sitemap;
- robots configuration.

App URL example:

```text
/apps/example-app
```

Developer URL:

```text
/developers/example-developer
```

Release URL:

```text
/apps/example-app/releases/1.4.2
```

---

# 23. Responsive UI Requirements

Design mobile-first.

Breakpoints:

- mobile;
- tablet;
- desktop.

The most important user action, **Download APK**, must be easy to reach on mobile.

Avoid:

- tiny buttons;
- dense tables on mobile;
- excessive animation;
- unnecessary modal chains.

Use accessible:

- contrast;
- keyboard navigation;
- semantic HTML;
- focus states;
- labels;
- error messages.

---

# 24. UI States

Every major screen must implement:

- loading;
- success;
- empty;
- error;
- permission denied;
- not found;
- unauthorized;
- rate limited.

Do not leave blank screens.

---

# 25. Developer Dashboard Screens

Required:

```text
/dashboard
/dashboard/apps
/dashboard/apps/new
/dashboard/apps/[id]
/dashboard/apps/[id]/releases
/dashboard/apps/[id]/settings
/dashboard/github
/dashboard/analytics
/dashboard/profile
/dashboard/settings
```

---

# 26. Admin Routes

Example:

```text
/admin
/admin/apps
/admin/apps/[id]
/admin/developers
/admin/reports
/admin/categories
/admin/featured
/admin/audit-logs
/admin/settings
```

Protect all admin routes server-side.

Do not rely only on hiding UI buttons.

---

# 27. File Naming Rule — NON-NEGOTIABLE

Every screen/component that represents a screen must have a clearly named code file corresponding to its screen/function.

Examples:

```text
HomeScreen.tsx
ExploreAppsScreen.tsx
AppDetailScreen.tsx
DeveloperProfileScreen.tsx
DownloadScreen.tsx

DeveloperDashboardScreen.tsx
AddAppScreen.tsx
ReleaseManagementScreen.tsx

AdminDashboardScreen.tsx
ReportsScreen.tsx
AppModerationScreen.tsx
```

Do not put the entire application into one giant file.

Use clear feature-based folders.

Example:

```text
src/
  app/
  components/
  features/
    apps/
    developers/
    github/
    releases/
    downloads/
    reports/
    admin/
  lib/
  server/
  db/
```

---

# 28. Ads Code Rule — NON-NEGOTIABLE

If advertisements are included, advertisement logic must be isolated.

Create a dedicated module/file such as:

```text
Ads.tsx
```

or:

```text
src/components/Ads.tsx
```

The exact implementation may use the selected ad provider.

The rest of the application must not contain hard-coded ad-provider logic.

The purpose is to allow test ads to be replaced later with production ads without changing every screen.

Every ad placement must be clearly identified.

Do not use deceptive ads that look like APK download buttons.

---

# 29. Environment Variables

Never hard-code:

- GitHub OAuth secrets;
- database credentials;
- webhook secrets;
- production API secrets;
- ad secrets;
- private signing passwords.

Use environment variables.

Provide:

```text
.env.example
```

with placeholders only.

---

# 30. GitHub Actions / CI/CD

Create a professional GitHub Actions workflow.

Minimum workflows:

```text
.github/workflows/ci.yml
.github/workflows/release.yml
```

CI should:

- install dependencies;
- lint;
- type-check;
- run tests;
- build;
- fail on errors.

For any future Android companion app, release workflow should:

1. Build signed APK.
2. Use the existing permanent keystore.
3. Never generate a new keystore.
4. Obtain version from project versioning.
5. Create a GitHub Release.
6. Upload the APK.
7. Keep only the newest 3 release APKs according to the project's defined retention policy.
8. Remove/archive older release APK assets/releases according to that policy.
9. Never delete the source repository.

For the current web-only MVP, do not create an Android build workflow that does not correspond to an actual Android project.

---

# 31. Android Signing Stability Rule

If a native Android project exists:

```text
Keystore:
app-release.keystore

Password:
khanioo
```

The keystore must be treated as permanent project identity.

Never:

```text
delete keystore
regenerate keystore
change password
change signing identity
```

unless the project owner explicitly authorizes a migration.

If signing fails because the keystore is unavailable, fail the build and report:

```text
Permanent release keystore is unavailable.
No replacement keystore will be generated automatically.
```

---

# 32. SHA-256 Persistence Rule

The coding agent must not remove SHA-256 functionality during refactoring.

Maintain both concepts where applicable:

```text
apk_file_sha256
signing_certificate_sha256
```

Historical release records must preserve their values.

When a new APK version is published:

```text
Old release
  SHA remains unchanged

New release
  New APK SHA is calculated/stored
```

If the signing certificate is the same:

```text
signing_certificate_sha256 remains the same
```

If the developer changes signing identity:

- flag the change;
- do not silently treat it as the same signing identity;
- show an appropriate warning;
- let admins/developer verify the change.

---

# 33. App Update Compatibility

When displaying releases, make it obvious which version is latest.

Example:

```text
Latest
v1.4.2

Previous
v1.4.1
v1.4.0
```

Do not overwrite old release information.

For a future native Android companion app, update comparison should use:

```text
package_name
version_code
version_name
```

Do not use version_name alone to determine whether an update is newer.

---

# 34. Privacy

Collect the minimum required information.

Do not expose:

- GitHub OAuth tokens;
- private repository contents;
- developer email unless explicitly intended;
- private account information.

Public developer profile should contain only information intentionally made public.

---

# 35. Error Handling

Examples:

### GitHub OAuth failure

```text
We couldn't connect your GitHub account.
Please try again.
```

### Repository inaccessible

```text
This repository is no longer accessible from your GitHub account.
Reconnect GitHub or select another repository.
```

### No APK found

```text
This release does not contain a supported APK asset.
```

### GitHub API rate limit

```text
GitHub temporarily limited API requests.
Please try syncing again later.
```

### Release deleted

Mark the release unavailable instead of silently breaking existing records.

---

# 36. Performance

Target:

- fast initial page load;
- server-render public app pages where useful;
- optimized images;
- lazy-load screenshots;
- cache GitHub metadata appropriately;
- avoid unnecessary client-side JavaScript;
- paginate large datasets.

Do not call GitHub API directly from every public page request.

Cache/synchronize metadata in PostgreSQL.

---

# 37. Architecture for Future Kotlin App

The backend must expose a clean API so a future native Kotlin app can consume:

```text
GET /api/apps
GET /api/apps/:slug
GET /api/apps/:slug/releases
GET /api/developers/:username
GET /api/categories
GET /api/search
```

Authentication endpoints should remain separate from public content endpoints.

Do not make the future Android app scrape the website HTML.

---

# 38. Testing Requirements

Create tests for:

## Authentication

- successful GitHub login;
- invalid OAuth state;
- revoked account.

## GitHub

- valid webhook;
- invalid webhook signature;
- release sync;
- duplicate release;
- deleted release;
- multiple APK assets.

## APK metadata

- APK detection;
- SHA-256 generation;
- version parsing;
- invalid asset.

## Authorization

- developer cannot edit another developer's app;
- normal user cannot access admin;
- admin can moderate.

## UI

- mobile;
- desktop;
- empty states;
- error states;
- download CTA.

---

# 39. Seed/Demo Data

Development environment may include clearly marked demo applications.

Never mix demo applications with production data.

Use:

```text
DEMO
```

labels where appropriate.

---

# 40. Deployment

Production environment must have:

- HTTPS;
- PostgreSQL;
- environment variables;
- GitHub OAuth app;
- GitHub webhook configuration;
- database migrations;
- logging;
- error monitoring;
- backups.

Before production:

```text
npm run lint
npm run typecheck
npm test
npm run build
```

All must pass.

---

# 41. Required Deliverables

The coding agent must deliver:

```text
Complete source code
Database schema/migrations
.env.example
README.md
CI workflow
Production build configuration
GitHub OAuth integration
GitHub webhook integration
Admin panel
Developer dashboard
Public website
Tests
```

If an Android companion app is part of the actual task:

```text
Android project
app-release.keystore
Signed release APK
Signing certificate SHA-256
Android CI/CD workflow
```

The keystore must NOT be committed to a public repository.

---

# 42. README Requirements

README must document:

- project overview;
- local setup;
- environment variables;
- database setup;
- GitHub OAuth setup;
- GitHub webhook setup;
- development commands;
- production deployment;
- testing;
- release process;
- Android signing process if Android project exists;
- SHA-256 retrieval/verification procedure;
- backup procedure for permanent signing keystore.

---

# 43. Final Acceptance Criteria

The project is complete only when:

- [ ] Public home page works.
- [ ] App discovery works.
- [ ] Search works.
- [ ] App detail page works.
- [ ] Developer GitHub login works.
- [ ] Developer can connect a repository.
- [ ] Releases can be synchronized.
- [ ] APK assets are detected.
- [ ] APK download links point to the correct GitHub Release assets.
- [ ] APK SHA-256 is preserved per asset/release.
- [ ] Historical releases remain intact.
- [ ] Developer dashboard works.
- [ ] Admin dashboard works.
- [ ] Reporting works.
- [ ] GitHub webhook signature validation works.
- [ ] Rate limiting exists.
- [ ] Authorization is server-side.
- [ ] SEO metadata exists.
- [ ] Mobile UI is polished.
- [ ] Desktop UI is polished.
- [ ] Loading/error/empty states exist.
- [ ] Ads, if enabled, are isolated in a dedicated Ads code file.
- [ ] No APK is unnecessarily stored on the platform server.
- [ ] No private developer signing key is requested or stored.
- [ ] Play Protect is not disabled or bypassed.
- [ ] If an Android companion app exists, its signing keystore is permanent.
- [ ] Android keystore password is `khanioo`.
- [ ] Android signing SHA-256 is recorded and preserved.
- [ ] A replacement keystore is never auto-generated.
- [ ] GitHub Actions CI passes.
- [ ] Release workflow is configured correctly.
- [ ] For an Android project, release APK retention is limited to the latest 3 according to the defined release-retention policy.
- [ ] Production build succeeds.
- [ ] All critical tests pass.

---

# 44. Agent Working Rule

Before changing architecture or removing a requirement from this document, inspect the existing implementation and explain the reason.

Do not:

- create duplicate screens;
- create duplicate database tables;
- silently remove SHA-256;
- regenerate signing keys;
- change the permanent keystore password;
- hard-code secrets;
- upload APK binaries unnecessarily;
- disable Play Protect;
- bypass Android security;
- expose OAuth tokens;
- use fake GitHub release data in production.

Build the system incrementally, keeping the application runnable after each major phase.

At the end, provide:

1. completed features;
2. files created/modified;
3. database migrations;
4. environment variables required;
5. GitHub configuration required;
6. test results;
7. production build result;
8. Android signing SHA-256 if an Android project exists;
9. exact location/backup status of the permanent keystore;
10. known limitations.
