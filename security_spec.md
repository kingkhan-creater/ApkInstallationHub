# Firestore Security Specification (Phase 0 TDD)

## 1. Core Data Invariants
1. **PII Isolation**: User email addresses reside exclusively in `/users/{uid}` and `/admins/{uid}`; public `/developers/{uid}` and `/apps/{appId}` documents never expose email PII. `/users/{uid}` is strictly readable and writable only by the authenticated owner (`request.auth.uid == uid`) or a verified admin.
2. **Identity & Role Integrity**: Non-admin users cannot create or escalate `role: 'admin'`, `isVerified: true`, `isFeatured: true`, `isSuspended: true`, `platformReviewed: true`, or `featuredLabel`.
3. **Master Gate Ownership**: An `/apps/{appId}` document requires an existing `/developers/{uid}` profile. Subcollection writes to `/apps/{appId}/releases/{releaseId}` and `/apps/{appId}/assets/{assetId}` enforce parent ownership via `get(/databases/$(database)/documents/apps/$(appId)).data.ownerUid == request.auth.uid` (or `isAdmin()`).
4. **Immutable Historical SHA-256**: Once an `/apps/{appId}/assets/{assetId}` document records a non-empty `apkFileSha256`, subsequent updates by a developer cannot alter or clear `apkFileSha256`, and non-admin deletes are forbidden.
5. **Temporal Integrity**: `createdAt` is locked to `request.time` on creation and immutable on update; `updatedAt` is locked to `request.time` on create and update.
6. **Public vs Private List Enforcement**: Public `list` queries on `/apps` must satisfy `resource.data.status == 'published'` unless the caller owns `resource.data.ownerUid == request.auth.uid` or is an admin.

## 2. The "Dirty Dozen" Attack Payloads
1. **Self-Admin Escalation on Signup**: `CREATE /users/{uid}` with `{ ..., role: "admin" }` by non-admin user -> `PERMISSION_DENIED`.
2. **Verified Email Spoofing**: Any write where `request.auth.token.email_verified == false` (even if `email == "king.khan648k@gmail.com"`) -> `PERMISSION_DENIED`.
3. **PII Cross-User Read**: `GET /users/{otherUid}` by another signed-in developer -> `PERMISSION_DENIED`.
4. **Shadow Verification Field Injection**: `CREATE /apps/{appId}` with `{ ..., platformReviewed: true, featuredLabel: "Editor Pick" }` by non-admin developer -> `PERMISSION_DENIED`.
5. **Ghost Field Injection**: `UPDATE /apps/{appId}` containing undeclared key `{ hackerFlag: true }` -> `PERMISSION_DENIED`.
6. **ID Poisoning Attack**: `CREATE /apps/bad$id!...` or 500-char document ID -> `PERMISSION_DENIED`.
7. **Orphaned Release Creation**: `CREATE /apps/{nonExistentApp}/releases/{relId}` or under another developer's app -> `PERMISSION_DENIED`.
8. **Historical SHA-256 Overwrite**: `UPDATE /apps/{appId}/assets/{assetId}` attempting to modify an existing non-empty `apkFileSha256` -> `PERMISSION_DENIED`.
9. **Client Timestamp Backdating**: `CREATE /apps/{appId}` with `createdAt` != `request.time` -> `PERMISSION_DENIED`.
10. **Terminal Report Tampering**: `UPDATE /reports/{reportId}` by reporter after status reaches `'resolved'` -> `PERMISSION_DENIED`.
11. **Oversized String / Array DoS**: `CREATE /apps/{appId}` with `tags` length > 10 or `shortDescription` > 220 chars -> `PERMISSION_DENIED`.
12. **Unscoped List Scraping**: `LIST /reports` or `LIST /users` or `LIST /apps` (including drafts) by unauthorized caller -> `PERMISSION_DENIED`.
