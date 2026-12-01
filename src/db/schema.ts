import { relations } from 'drizzle-orm';
import {
  bigint,
  boolean,
  integer,
  jsonb,
  pgTable,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';

// 1. Users
export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(), // Firebase UID or synthetic "github:<id>"
  email: text('email').notNull(),
  name: text('name').notNull().default(''),
  avatarUrl: text('avatar_url').notNull().default(''),
  role: text('role').notNull().default('developer'), // 'visitor' | 'developer' | 'admin'
  isSuspended: boolean('is_suspended').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// 2. Developers
export const developers = pgTable('developers', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull()
    .unique(),
  username: text('username').notNull().unique(),
  displayName: text('display_name').notNull(),
  bio: text('bio').notNull().default(''),
  websiteUrl: text('website_url').notNull().default(''),
  supportEmail: text('support_email').notNull().default(''),
  avatarUrl: text('avatar_url').notNull().default(''),
  isVerified: boolean('is_verified').notNull().default(false),
  isFeatured: boolean('is_featured').notNull().default(false),
  isSuspended: boolean('is_suspended').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// 3. GitHub Accounts
export const githubAccounts = pgTable('github_accounts', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull()
    .unique(),
  githubUserId: bigint('github_user_id', { mode: 'number' }).notNull().unique(),
  githubLogin: text('github_login').notNull(),
  avatarUrl: text('avatar_url').notNull().default(''),
  profileUrl: text('profile_url').notNull().default(''),
  accessTokenEncrypted: text('access_token_encrypted').notNull().default(''),
  scopes: text('scopes').notNull().default('read:user,public_repo'),
  connectedAt: timestamp('connected_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// 4. Categories
export const categories = pgTable('categories', {
  id: serial('id').primaryKey(),
  slug: text('slug').notNull().unique(),
  name: text('name').notNull(),
  description: text('description').notNull().default(''),
  iconName: text('icon_name').notNull().default('smartphone'),
  sortOrder: integer('sort_order').notNull().default(0),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 5. Apps
export const apps = pgTable('apps', {
  id: serial('id').primaryKey(),
  developerId: integer('developer_id')
    .references(() => developers.id, { onDelete: 'cascade' })
    .notNull(),
  categoryId: integer('category_id')
    .references(() => categories.id, { onDelete: 'set null' }),
  slug: text('slug').notNull().unique(),
  name: text('name').notNull(),
  packageName: text('package_name').notNull(),
  shortDescription: text('short_description').notNull(),
  fullDescription: text('full_description').notNull(),
  iconUrl: text('icon_url').notNull().default(''),
  websiteUrl: text('website_url').notNull().default(''),
  privacyPolicyUrl: text('privacy_policy_url').notNull().default(''),
  supportUrl: text('support_url').notNull().default(''),
  status: text('status').notNull().default('published'), // 'draft' | 'pending_review' | 'published' | 'unpublished' | 'hidden' | 'rejected'
  isDemo: boolean('is_demo').notNull().default(false),
  latestVersionName: text('latest_version_name').notNull().default(''),
  latestVersionCode: integer('latest_version_code').notNull().default(0),
  downloadCount: integer('download_count').notNull().default(0),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
  publishedAt: timestamp('published_at'),
});

// 6. App Repositories
export const appRepositories = pgTable('app_repositories', {
  id: serial('id').primaryKey(),
  appId: integer('app_id')
    .references(() => apps.id, { onDelete: 'cascade' })
    .notNull()
    .unique(),
  githubRepositoryId: bigint('github_repository_id', { mode: 'number' }).notNull().unique(),
  owner: text('owner').notNull(),
  name: text('name').notNull(),
  fullName: text('full_name').notNull(),
  htmlUrl: text('html_url').notNull(),
  description: text('description').notNull().default(''),
  defaultBranch: text('default_branch').notNull().default('main'),
  stargazersCount: integer('stargazers_count').notNull().default(0),
  webhookId: bigint('webhook_id', { mode: 'number' }),
  webhookSecretEncrypted: text('webhook_secret_encrypted').notNull().default(''),
  lastSyncedAt: timestamp('last_synced_at'),
  syncStatus: text('sync_status').notNull().default('idle'), // 'idle' | 'syncing' | 'success' | 'error'
  syncError: text('sync_error').notNull().default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// 7. Releases (historical releases preserved; never overwritten on new release)
export const releases = pgTable('releases', {
  id: serial('id').primaryKey(),
  appId: integer('app_id')
    .references(() => apps.id, { onDelete: 'cascade' })
    .notNull(),
  githubReleaseId: bigint('github_release_id', { mode: 'number' }).notNull().unique(),
  tagName: text('tag_name').notNull(),
  releaseName: text('release_name').notNull(),
  releaseNotes: text('release_notes').notNull().default(''),
  publishedAt: timestamp('published_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
  githubReleaseUrl: text('github_release_url').notNull(),
  isPrerelease: boolean('is_prerelease').notNull().default(false),
  isDraft: boolean('is_draft').notNull().default(false),
  isDeletedUpstream: boolean('is_deleted_upstream').notNull().default(false),
  isLatest: boolean('is_latest').notNull().default(false),
});

// 8. APK Assets (per release/asset, explicit apk_file_sha256 vs signing_certificate_sha256)
export const apkAssets = pgTable('apk_assets', {
  id: serial('id').primaryKey(),
  releaseId: integer('release_id')
    .references(() => releases.id, { onDelete: 'cascade' })
    .notNull(),
  githubAssetId: bigint('github_asset_id', { mode: 'number' }).notNull().unique(),
  fileName: text('file_name').notNull(),
  downloadUrl: text('download_url').notNull(),
  sizeBytes: bigint('size_bytes', { mode: 'number' }).notNull().default(0),
  contentType: text('content_type').notNull().default('application/vnd.android.package-archive'),
  apkFileSha256: text('apk_file_sha256').notNull().default(''),
  signingCertificateSha256: text('signing_certificate_sha256').notNull().default(''),
  signingIdentityChanged: boolean('signing_identity_changed').notNull().default(false),
  packageName: text('package_name').notNull().default(''),
  versionName: text('version_name').notNull().default(''),
  versionCode: integer('version_code').notNull().default(1),
  minSdk: integer('min_sdk').notNull().default(24),
  targetSdk: integer('target_sdk').notNull().default(35),
  architecture: text('architecture').notNull().default('universal'), // 'universal' | 'arm64-v8a' | 'armeabi-v7a' | 'x86_64' | 'x86'
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// 9. App Screenshots
export const appScreenshots = pgTable('app_screenshots', {
  id: serial('id').primaryKey(),
  appId: integer('app_id')
    .references(() => apps.id, { onDelete: 'cascade' })
    .notNull(),
  imageUrl: text('image_url').notNull(),
  caption: text('caption').notNull().default(''),
  sortOrder: integer('sort_order').notNull().default(0),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 10. Tags
export const tags = pgTable('tags', {
  id: serial('id').primaryKey(),
  slug: text('slug').notNull().unique(),
  name: text('name').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 11. App Tags
export const appTags = pgTable(
  'app_tags',
  {
    id: serial('id').primaryKey(),
    appId: integer('app_id')
      .references(() => apps.id, { onDelete: 'cascade' })
      .notNull(),
    tagId: integer('tag_id')
      .references(() => tags.id, { onDelete: 'cascade' })
      .notNull(),
  },
  (table) => [uniqueIndex('app_tags_app_tag_idx').on(table.appId, table.tagId)]
);

// 12. Downloads
export const downloads = pgTable('downloads', {
  id: serial('id').primaryKey(),
  appId: integer('app_id')
    .references(() => apps.id, { onDelete: 'cascade' })
    .notNull(),
  releaseId: integer('release_id')
    .references(() => releases.id, { onDelete: 'cascade' })
    .notNull(),
  assetId: integer('asset_id')
    .references(() => apkAssets.id, { onDelete: 'cascade' })
    .notNull(),
  eventType: text('event_type').notNull().default('download_clicked'),
  ipHash: text('ip_hash').notNull().default(''),
  userAgentFamily: text('user_agent_family').notNull().default('unknown'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 13. Reports
export const reports = pgTable('reports', {
  id: serial('id').primaryKey(),
  appId: integer('app_id')
    .references(() => apps.id, { onDelete: 'cascade' })
    .notNull(),
  reporterUserId: integer('reporter_user_id').references(() => users.id, { onDelete: 'set null' }),
  reason: text('reason').notNull(), // 'malware' | 'fake_app' | 'copyright' | 'scam' | 'broken_apk' | 'misleading' | 'other'
  details: text('details').notNull().default(''),
  reporterIpHash: text('reporter_ip_hash').notNull().default(''),
  status: text('status').notNull().default('open'), // 'open' | 'investigating' | 'resolved' | 'dismissed'
  adminNotes: text('admin_notes').notNull().default(''),
  resolvedBy: integer('resolved_by').references(() => users.id, { onDelete: 'set null' }),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// 14. App Verifications
export const appVerifications = pgTable('app_verifications', {
  id: serial('id').primaryKey(),
  appId: integer('app_id')
    .references(() => apps.id, { onDelete: 'cascade' })
    .notNull()
    .unique(),
  githubConnected: boolean('github_connected').notNull().default(false),
  repositoryVerified: boolean('repository_verified').notNull().default(false),
  platformReviewed: boolean('platform_reviewed').notNull().default(false),
  reviewedBy: integer('reviewed_by').references(() => users.id, { onDelete: 'set null' }),
  reviewNotes: text('review_notes').notNull().default(''),
  reviewedAt: timestamp('reviewed_at'),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// 15. Developer Verifications
export const developerVerifications = pgTable('developer_verifications', {
  id: serial('id').primaryKey(),
  developerId: integer('developer_id')
    .references(() => developers.id, { onDelete: 'cascade' })
    .notNull()
    .unique(),
  githubConnected: boolean('github_connected').notNull().default(false),
  identityVerified: boolean('identity_verified').notNull().default(false),
  verifiedBy: integer('verified_by').references(() => users.id, { onDelete: 'set null' }),
  notes: text('notes').notNull().default(''),
  verifiedAt: timestamp('verified_at'),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// 16. Audit Logs
export const auditLogs = pgTable('audit_logs', {
  id: serial('id').primaryKey(),
  actorUserId: integer('actor_user_id').references(() => users.id, { onDelete: 'set null' }),
  action: text('action').notNull(),
  targetType: text('target_type').notNull(),
  targetId: text('target_id').notNull(),
  metadataJson: jsonb('metadata_json').$type<Record<string, unknown>>().default({}).notNull(),
  ipHash: text('ip_hash').notNull().default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 17. Notifications
export const notifications = pgTable('notifications', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  title: text('title').notNull(),
  message: text('message').notNull(),
  type: text('type').notNull().default('info'), // 'info' | 'release' | 'moderation' | 'security'
  linkUrl: text('link_url').notNull().default(''),
  isRead: boolean('is_read').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 18. Featured Apps
export const featuredApps = pgTable('featured_apps', {
  id: serial('id').primaryKey(),
  appId: integer('app_id')
    .references(() => apps.id, { onDelete: 'cascade' })
    .notNull()
    .unique(),
  position: integer('position').notNull().default(0),
  label: text('label').notNull().default('Featured'),
  featuredBy: integer('featured_by').references(() => users.id, { onDelete: 'set null' }),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 19. Platform Settings (for admin settings screen)
export const platformSettings = pgTable('platform_settings', {
  id: serial('id').primaryKey(),
  key: text('key').notNull().unique(),
  valueJson: jsonb('value_json').$type<Record<string, unknown>>().default({}).notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// Relations
export const usersRelations = relations(users, ({ one, many }) => ({
  developer: one(developers, { fields: [users.id], references: [developers.userId] }),
  githubAccount: one(githubAccounts, { fields: [users.id], references: [githubAccounts.userId] }),
  notifications: many(notifications),
}));

export const developersRelations = relations(developers, ({ one, many }) => ({
  user: one(users, { fields: [developers.userId], references: [users.id] }),
  apps: many(apps),
  verification: one(developerVerifications, {
    fields: [developers.id],
    references: [developerVerifications.developerId],
  }),
}));

export const appsRelations = relations(apps, ({ one, many }) => ({
  developer: one(developers, { fields: [apps.developerId], references: [developers.id] }),
  category: one(categories, { fields: [apps.categoryId], references: [categories.id] }),
  repository: one(appRepositories, { fields: [apps.id], references: [appRepositories.appId] }),
  verification: one(appVerifications, { fields: [apps.id], references: [appVerifications.appId] }),
  featured: one(featuredApps, { fields: [apps.id], references: [featuredApps.appId] }),
  releases: many(releases),
  screenshots: many(appScreenshots),
  appTags: many(appTags),
  reports: many(reports),
}));

export const releasesRelations = relations(releases, ({ one, many }) => ({
  app: one(apps, { fields: [releases.appId], references: [apps.id] }),
  assets: many(apkAssets),
}));

export const apkAssetsRelations = relations(apkAssets, ({ one }) => ({
  release: one(releases, { fields: [apkAssets.releaseId], references: [releases.id] }),
}));

export const appTagsRelations = relations(appTags, ({ one }) => ({
  app: one(apps, { fields: [appTags.appId], references: [apps.id] }),
  tag: one(tags, { fields: [appTags.tagId], references: [tags.id] }),
}));
