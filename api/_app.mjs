var __defProp = Object.defineProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};

// src/server/app.ts
import express6 from "express";
import cookieParser from "cookie-parser";
import { eq as eq9 } from "drizzle-orm";

// src/db/index.ts
import { drizzle } from "drizzle-orm/node-postgres";
import pg from "pg";

// src/db/schema.ts
var schema_exports = {};
__export(schema_exports, {
  apkAssets: () => apkAssets,
  apkAssetsRelations: () => apkAssetsRelations,
  appRepositories: () => appRepositories,
  appScreenshots: () => appScreenshots,
  appTags: () => appTags,
  appTagsRelations: () => appTagsRelations,
  appVerifications: () => appVerifications,
  apps: () => apps,
  appsRelations: () => appsRelations,
  auditLogs: () => auditLogs,
  categories: () => categories,
  developerVerifications: () => developerVerifications,
  developers: () => developers,
  developersRelations: () => developersRelations,
  downloads: () => downloads,
  featuredApps: () => featuredApps,
  githubAccounts: () => githubAccounts,
  notifications: () => notifications,
  platformSettings: () => platformSettings,
  releases: () => releases,
  releasesRelations: () => releasesRelations,
  reports: () => reports,
  tags: () => tags,
  users: () => users,
  usersRelations: () => usersRelations
});
import { relations } from "drizzle-orm";
import {
  bigint,
  boolean,
  integer,
  jsonb,
  pgTable,
  serial,
  text,
  timestamp,
  uniqueIndex
} from "drizzle-orm/pg-core";
var users = pgTable("users", {
  id: serial("id").primaryKey(),
  uid: text("uid").notNull().unique(),
  // Firebase UID or synthetic "github:<id>"
  email: text("email").notNull(),
  name: text("name").notNull().default(""),
  avatarUrl: text("avatar_url").notNull().default(""),
  role: text("role").notNull().default("developer"),
  // 'visitor' | 'developer' | 'admin'
  isSuspended: boolean("is_suspended").notNull().default(false),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull()
});
var developers = pgTable("developers", {
  id: serial("id").primaryKey(),
  userId: integer("user_id").references(() => users.id, { onDelete: "cascade" }).notNull().unique(),
  username: text("username").notNull().unique(),
  displayName: text("display_name").notNull(),
  bio: text("bio").notNull().default(""),
  websiteUrl: text("website_url").notNull().default(""),
  supportEmail: text("support_email").notNull().default(""),
  avatarUrl: text("avatar_url").notNull().default(""),
  isVerified: boolean("is_verified").notNull().default(false),
  isFeatured: boolean("is_featured").notNull().default(false),
  isSuspended: boolean("is_suspended").notNull().default(false),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull()
});
var githubAccounts = pgTable("github_accounts", {
  id: serial("id").primaryKey(),
  userId: integer("user_id").references(() => users.id, { onDelete: "cascade" }).notNull().unique(),
  githubUserId: bigint("github_user_id", { mode: "number" }).notNull().unique(),
  githubLogin: text("github_login").notNull(),
  avatarUrl: text("avatar_url").notNull().default(""),
  profileUrl: text("profile_url").notNull().default(""),
  accessTokenEncrypted: text("access_token_encrypted").notNull().default(""),
  scopes: text("scopes").notNull().default("read:user,public_repo"),
  connectedAt: timestamp("connected_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull()
});
var categories = pgTable("categories", {
  id: serial("id").primaryKey(),
  slug: text("slug").notNull().unique(),
  name: text("name").notNull(),
  description: text("description").notNull().default(""),
  iconName: text("icon_name").notNull().default("smartphone"),
  sortOrder: integer("sort_order").notNull().default(0),
  createdAt: timestamp("created_at").defaultNow().notNull()
});
var apps = pgTable("apps", {
  id: serial("id").primaryKey(),
  developerId: integer("developer_id").references(() => developers.id, { onDelete: "cascade" }).notNull(),
  categoryId: integer("category_id").references(() => categories.id, { onDelete: "set null" }),
  slug: text("slug").notNull().unique(),
  name: text("name").notNull(),
  packageName: text("package_name").notNull(),
  shortDescription: text("short_description").notNull(),
  fullDescription: text("full_description").notNull(),
  iconUrl: text("icon_url").notNull().default(""),
  websiteUrl: text("website_url").notNull().default(""),
  privacyPolicyUrl: text("privacy_policy_url").notNull().default(""),
  supportUrl: text("support_url").notNull().default(""),
  status: text("status").notNull().default("published"),
  // 'draft' | 'pending_review' | 'published' | 'unpublished' | 'hidden' | 'rejected'
  isDemo: boolean("is_demo").notNull().default(false),
  latestVersionName: text("latest_version_name").notNull().default(""),
  latestVersionCode: integer("latest_version_code").notNull().default(0),
  downloadCount: integer("download_count").notNull().default(0),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
  publishedAt: timestamp("published_at")
});
var appRepositories = pgTable("app_repositories", {
  id: serial("id").primaryKey(),
  appId: integer("app_id").references(() => apps.id, { onDelete: "cascade" }).notNull().unique(),
  githubRepositoryId: bigint("github_repository_id", { mode: "number" }).notNull().unique(),
  owner: text("owner").notNull(),
  name: text("name").notNull(),
  fullName: text("full_name").notNull(),
  htmlUrl: text("html_url").notNull(),
  description: text("description").notNull().default(""),
  defaultBranch: text("default_branch").notNull().default("main"),
  stargazersCount: integer("stargazers_count").notNull().default(0),
  webhookId: bigint("webhook_id", { mode: "number" }),
  webhookSecretEncrypted: text("webhook_secret_encrypted").notNull().default(""),
  lastSyncedAt: timestamp("last_synced_at"),
  syncStatus: text("sync_status").notNull().default("idle"),
  // 'idle' | 'syncing' | 'success' | 'error'
  syncError: text("sync_error").notNull().default(""),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull()
});
var releases = pgTable("releases", {
  id: serial("id").primaryKey(),
  appId: integer("app_id").references(() => apps.id, { onDelete: "cascade" }).notNull(),
  githubReleaseId: bigint("github_release_id", { mode: "number" }).notNull().unique(),
  tagName: text("tag_name").notNull(),
  releaseName: text("release_name").notNull(),
  releaseNotes: text("release_notes").notNull().default(""),
  publishedAt: timestamp("published_at"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
  githubReleaseUrl: text("github_release_url").notNull(),
  isPrerelease: boolean("is_prerelease").notNull().default(false),
  isDraft: boolean("is_draft").notNull().default(false),
  isDeletedUpstream: boolean("is_deleted_upstream").notNull().default(false),
  isLatest: boolean("is_latest").notNull().default(false)
});
var apkAssets = pgTable("apk_assets", {
  id: serial("id").primaryKey(),
  releaseId: integer("release_id").references(() => releases.id, { onDelete: "cascade" }).notNull(),
  githubAssetId: bigint("github_asset_id", { mode: "number" }).notNull().unique(),
  fileName: text("file_name").notNull(),
  downloadUrl: text("download_url").notNull(),
  sizeBytes: bigint("size_bytes", { mode: "number" }).notNull().default(0),
  contentType: text("content_type").notNull().default("application/vnd.android.package-archive"),
  apkFileSha256: text("apk_file_sha256").notNull().default(""),
  signingCertificateSha256: text("signing_certificate_sha256").notNull().default(""),
  signingIdentityChanged: boolean("signing_identity_changed").notNull().default(false),
  packageName: text("package_name").notNull().default(""),
  versionName: text("version_name").notNull().default(""),
  versionCode: integer("version_code").notNull().default(1),
  minSdk: integer("min_sdk").notNull().default(24),
  targetSdk: integer("target_sdk").notNull().default(35),
  architecture: text("architecture").notNull().default("universal"),
  // 'universal' | 'arm64-v8a' | 'armeabi-v7a' | 'x86_64' | 'x86'
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull()
});
var appScreenshots = pgTable("app_screenshots", {
  id: serial("id").primaryKey(),
  appId: integer("app_id").references(() => apps.id, { onDelete: "cascade" }).notNull(),
  imageUrl: text("image_url").notNull(),
  caption: text("caption").notNull().default(""),
  sortOrder: integer("sort_order").notNull().default(0),
  createdAt: timestamp("created_at").defaultNow().notNull()
});
var tags = pgTable("tags", {
  id: serial("id").primaryKey(),
  slug: text("slug").notNull().unique(),
  name: text("name").notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull()
});
var appTags = pgTable(
  "app_tags",
  {
    id: serial("id").primaryKey(),
    appId: integer("app_id").references(() => apps.id, { onDelete: "cascade" }).notNull(),
    tagId: integer("tag_id").references(() => tags.id, { onDelete: "cascade" }).notNull()
  },
  (table) => [uniqueIndex("app_tags_app_tag_idx").on(table.appId, table.tagId)]
);
var downloads = pgTable("downloads", {
  id: serial("id").primaryKey(),
  appId: integer("app_id").references(() => apps.id, { onDelete: "cascade" }).notNull(),
  releaseId: integer("release_id").references(() => releases.id, { onDelete: "cascade" }).notNull(),
  assetId: integer("asset_id").references(() => apkAssets.id, { onDelete: "cascade" }).notNull(),
  eventType: text("event_type").notNull().default("download_clicked"),
  ipHash: text("ip_hash").notNull().default(""),
  userAgentFamily: text("user_agent_family").notNull().default("unknown"),
  createdAt: timestamp("created_at").defaultNow().notNull()
});
var reports = pgTable("reports", {
  id: serial("id").primaryKey(),
  appId: integer("app_id").references(() => apps.id, { onDelete: "cascade" }).notNull(),
  reporterUserId: integer("reporter_user_id").references(() => users.id, { onDelete: "set null" }),
  reason: text("reason").notNull(),
  // 'malware' | 'fake_app' | 'copyright' | 'scam' | 'broken_apk' | 'misleading' | 'other'
  details: text("details").notNull().default(""),
  reporterIpHash: text("reporter_ip_hash").notNull().default(""),
  status: text("status").notNull().default("open"),
  // 'open' | 'investigating' | 'resolved' | 'dismissed'
  adminNotes: text("admin_notes").notNull().default(""),
  resolvedBy: integer("resolved_by").references(() => users.id, { onDelete: "set null" }),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull()
});
var appVerifications = pgTable("app_verifications", {
  id: serial("id").primaryKey(),
  appId: integer("app_id").references(() => apps.id, { onDelete: "cascade" }).notNull().unique(),
  githubConnected: boolean("github_connected").notNull().default(false),
  repositoryVerified: boolean("repository_verified").notNull().default(false),
  platformReviewed: boolean("platform_reviewed").notNull().default(false),
  reviewedBy: integer("reviewed_by").references(() => users.id, { onDelete: "set null" }),
  reviewNotes: text("review_notes").notNull().default(""),
  reviewedAt: timestamp("reviewed_at"),
  updatedAt: timestamp("updated_at").defaultNow().notNull()
});
var developerVerifications = pgTable("developer_verifications", {
  id: serial("id").primaryKey(),
  developerId: integer("developer_id").references(() => developers.id, { onDelete: "cascade" }).notNull().unique(),
  githubConnected: boolean("github_connected").notNull().default(false),
  identityVerified: boolean("identity_verified").notNull().default(false),
  verifiedBy: integer("verified_by").references(() => users.id, { onDelete: "set null" }),
  notes: text("notes").notNull().default(""),
  verifiedAt: timestamp("verified_at"),
  updatedAt: timestamp("updated_at").defaultNow().notNull()
});
var auditLogs = pgTable("audit_logs", {
  id: serial("id").primaryKey(),
  actorUserId: integer("actor_user_id").references(() => users.id, { onDelete: "set null" }),
  action: text("action").notNull(),
  targetType: text("target_type").notNull(),
  targetId: text("target_id").notNull(),
  metadataJson: jsonb("metadata_json").$type().default({}).notNull(),
  ipHash: text("ip_hash").notNull().default(""),
  createdAt: timestamp("created_at").defaultNow().notNull()
});
var notifications = pgTable("notifications", {
  id: serial("id").primaryKey(),
  userId: integer("user_id").references(() => users.id, { onDelete: "cascade" }).notNull(),
  title: text("title").notNull(),
  message: text("message").notNull(),
  type: text("type").notNull().default("info"),
  // 'info' | 'release' | 'moderation' | 'security'
  linkUrl: text("link_url").notNull().default(""),
  isRead: boolean("is_read").notNull().default(false),
  createdAt: timestamp("created_at").defaultNow().notNull()
});
var featuredApps = pgTable("featured_apps", {
  id: serial("id").primaryKey(),
  appId: integer("app_id").references(() => apps.id, { onDelete: "cascade" }).notNull().unique(),
  position: integer("position").notNull().default(0),
  label: text("label").notNull().default("Featured"),
  featuredBy: integer("featured_by").references(() => users.id, { onDelete: "set null" }),
  createdAt: timestamp("created_at").defaultNow().notNull()
});
var platformSettings = pgTable("platform_settings", {
  id: serial("id").primaryKey(),
  key: text("key").notNull().unique(),
  valueJson: jsonb("value_json").$type().default({}).notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull()
});
var usersRelations = relations(users, ({ one, many }) => ({
  developer: one(developers, { fields: [users.id], references: [developers.userId] }),
  githubAccount: one(githubAccounts, { fields: [users.id], references: [githubAccounts.userId] }),
  notifications: many(notifications)
}));
var developersRelations = relations(developers, ({ one, many }) => ({
  user: one(users, { fields: [developers.userId], references: [users.id] }),
  apps: many(apps),
  verification: one(developerVerifications, {
    fields: [developers.id],
    references: [developerVerifications.developerId]
  })
}));
var appsRelations = relations(apps, ({ one, many }) => ({
  developer: one(developers, { fields: [apps.developerId], references: [developers.id] }),
  category: one(categories, { fields: [apps.categoryId], references: [categories.id] }),
  repository: one(appRepositories, { fields: [apps.id], references: [appRepositories.appId] }),
  verification: one(appVerifications, { fields: [apps.id], references: [appVerifications.appId] }),
  featured: one(featuredApps, { fields: [apps.id], references: [featuredApps.appId] }),
  releases: many(releases),
  screenshots: many(appScreenshots),
  appTags: many(appTags),
  reports: many(reports)
}));
var releasesRelations = relations(releases, ({ one, many }) => ({
  app: one(apps, { fields: [releases.appId], references: [apps.id] }),
  assets: many(apkAssets)
}));
var apkAssetsRelations = relations(apkAssets, ({ one }) => ({
  release: one(releases, { fields: [apkAssets.releaseId], references: [releases.id] })
}));
var appTagsRelations = relations(appTags, ({ one }) => ({
  app: one(apps, { fields: [appTags.appId], references: [apps.id] }),
  tag: one(tags, { fields: [appTags.tagId], references: [tags.id] })
}));

// src/db/index.ts
var { Pool } = pg;
function shouldUseSsl(host) {
  if (!host) return false;
  if (process.env.SQL_SSL === "false") return false;
  if (process.env.SQL_SSL === "true") return true;
  return !host.startsWith("/");
}
var createPool = () => {
  if (!global._postgresPool) {
    const host = process.env.SQL_HOST;
    const useSsl = shouldUseSsl(host);
    global._postgresPool = new Pool({
      host,
      port: process.env.SQL_PORT ? Number(process.env.SQL_PORT) : 5432,
      user: process.env.SQL_USER,
      password: process.env.SQL_PASSWORD,
      database: process.env.SQL_DB_NAME,
      ssl: useSsl ? { rejectUnauthorized: false } : void 0,
      max: 10,
      connectionTimeoutMillis: 15e3
    });
    global._postgresPool.on("error", (err) => {
      console.error("Unexpected error on idle SQL pool client:", err);
    });
  }
  return global._postgresPool;
};
var pool = createPool();
var db = drizzle(pool, { schema: schema_exports });

// src/server/routes/publicRoutes.ts
import express from "express";
import { and, desc, eq as eq3, ilike, inArray, or, sql } from "drizzle-orm";

// src/db/seed.ts
import { count, eq } from "drizzle-orm";
var bootstrapPromise = null;
var DEFAULT_CATEGORIES = [
  { slug: "developer-tools", name: "Developer Tools", description: "Debuggers, git clients, terminals, and utilities for engineers.", iconName: "terminal", sortOrder: 1 },
  { slug: "productivity", name: "Productivity", description: "Note-taking, task managers, timers, and offline workspaces.", iconName: "layers", sortOrder: 2 },
  { slug: "privacy-security", name: "Privacy & Security", description: "Password vaults, local firewalls, and encrypted tools.", iconName: "shield", sortOrder: 3 },
  { slug: "media-audio", name: "Media & Audio", description: "Open-source players, podcast apps, and audio recorders.", iconName: "music", sortOrder: 4 },
  { slug: "system-utilities", name: "System Utilities", description: "Battery monitors, file managers, and launcher tools.", iconName: "cpu", sortOrder: 5 },
  { slug: "education", name: "Education", description: "Flashcards, language tools, and STEM reference apps.", iconName: "book", sortOrder: 6 }
];
async function ensureSeeded() {
  if (bootstrapPromise) return bootstrapPromise;
  bootstrapPromise = (async () => {
    try {
      const existingCats = await db.select({ value: count() }).from(categories);
      if ((existingCats[0]?.value ?? 0) === 0) {
        await db.insert(categories).values(DEFAULT_CATEGORIES).onConflictDoNothing();
      }
      const existingSettings = await db.select({ value: count() }).from(platformSettings);
      if ((existingSettings[0]?.value ?? 0) === 0) {
        await db.insert(platformSettings).values([
          {
            key: "general",
            valueJson: {
              platformName: "APKHub",
              allowPublicDemoApps: true,
              requireAdminReviewBeforePublish: false,
              rateLimitRequestsPerMinute: 120
            }
          }
        ]).onConflictDoNothing();
      }
      const existingApps = await db.select({ value: count() }).from(apps);
      if ((existingApps[0]?.value ?? 0) === 0 && process.env.NODE_ENV !== "production") {
        await seedDemoCatalog();
      }
    } catch (error) {
      bootstrapPromise = null;
      console.error("Seed check error:", error);
    }
  })();
  return bootstrapPromise;
}
async function seedDemoCatalog() {
  const allCats = await db.select().from(categories);
  const catMap = new Map(allCats.map((c) => [c.slug, c.id]));
  const [demoUser] = await db.insert(users).values({
    uid: "demo-dev-001",
    email: "indie-lab@example.org",
    name: "Kiran Patel",
    role: "developer"
  }).onConflictDoUpdate({
    target: users.uid,
    set: { name: "Kiran Patel" }
  }).returning();
  const [demoDev] = await db.insert(developers).values({
    userId: demoUser.id,
    username: "kiran-indie-lab",
    displayName: "Kiran Indie Lab",
    bio: "Independent Android developer building offline-first productivity and system utilities released openly via GitHub Releases.",
    websiteUrl: "https://github.com/kiran-indie-lab",
    isVerified: true,
    isFeatured: true
  }).onConflictDoNothing().returning();
  const dev = demoDev ?? (await db.select().from(developers).where(eq(developers.username, "kiran-indie-lab")))[0];
  if (!dev) return;
  await db.insert(developerVerifications).values({
    developerId: dev.id,
    githubConnected: true,
    identityVerified: true,
    notes: "Demo showcase developer",
    verifiedAt: /* @__PURE__ */ new Date()
  }).onConflictDoNothing();
  const demoTagNames = ["Open Source", "Material 3", "Offline First", "Zero Trackers", "Kotlin"];
  const tagIds = {};
  for (const name of demoTagNames) {
    const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, "-");
    await db.insert(tags).values({ slug, name }).onConflictDoNothing();
    const [row] = await db.select().from(tags).where(eq(tags.slug, slug));
    if (row) tagIds[slug] = row.id;
  }
  const demoAppsData = [
    {
      slug: "pocketgit-client",
      name: "PocketGit Inspector",
      packageName: "dev.apkhub.demo.pocketgit",
      categorySlug: "developer-tools",
      shortDescription: "Inspect commits, diffs, and GitHub Release artifacts directly from Android.",
      fullDescription: "PocketGit Inspector is a lightweight Kotlin + Jetpack Compose companion for reviewing pull requests, inspecting release checksums, and browsing local git repositories offline.\n\nAll binaries are published transparently through GitHub Releases with verifiable SHA-256 checksums.",
      latestVersionName: "1.4.2",
      latestVersionCode: 142,
      downloadCount: 1840,
      repoId: 9900001,
      repoName: "pocketgit-inspector",
      releaseTags: ["1.4.2", "1.4.1", "1.4.0"],
      tagSlugs: ["open-source", "kotlin", "material-3"]
    },
    {
      slug: "fieldnotes-offline",
      name: "FieldNotes Vault",
      packageName: "dev.apkhub.demo.fieldnotes",
      categorySlug: "productivity",
      shortDescription: "Markdown notebook with local encrypted backups and zero cloud lock-in.",
      fullDescription: "FieldNotes Vault keeps your technical notes, checklists, and snippets in plain Markdown files stored locally on your device.\n\nExport encrypted archives anytime or sync with your own folder provider.",
      latestVersionName: "2.1.0",
      latestVersionCode: 210,
      downloadCount: 1295,
      repoId: 9900002,
      repoName: "fieldnotes-vault",
      releaseTags: ["2.1.0", "2.0.4"],
      tagSlugs: ["offline-first", "zero-trackers", "material-3"]
    },
    {
      slug: "netguard-monitor",
      name: "PacketPulse Meter",
      packageName: "dev.apkhub.demo.packetpulse",
      categorySlug: "system-utilities",
      shortDescription: "Real-time per-app bandwidth telemetry and DNS latency diagnostics.",
      fullDescription: "PacketPulse Meter helps developers diagnose mobile API calls, inspect latency spikes, and measure foreground vs background data usage without root permissions.",
      latestVersionName: "1.1.5",
      latestVersionCode: 115,
      downloadCount: 920,
      repoId: 9900003,
      repoName: "packetpulse-meter",
      releaseTags: ["1.1.5", "1.1.0"],
      tagSlugs: ["open-source", "zero-trackers", "kotlin"]
    }
  ];
  for (let idx = 0; idx < demoAppsData.length; idx++) {
    const item = demoAppsData[idx];
    const [insertedApp] = await db.insert(apps).values({
      developerId: dev.id,
      categoryId: catMap.get(item.categorySlug) ?? null,
      slug: item.slug,
      name: item.name,
      packageName: item.packageName,
      shortDescription: item.shortDescription,
      fullDescription: item.fullDescription,
      status: "published",
      isDemo: true,
      latestVersionName: item.latestVersionName,
      latestVersionCode: item.latestVersionCode,
      downloadCount: item.downloadCount,
      publishedAt: new Date(Date.now() - idx * 864e5 * 3)
    }).onConflictDoNothing().returning();
    if (!insertedApp) continue;
    await db.insert(appRepositories).values({
      appId: insertedApp.id,
      githubRepositoryId: item.repoId,
      owner: "kiran-indie-lab",
      name: item.repoName,
      fullName: `kiran-indie-lab/${item.repoName}`,
      htmlUrl: `https://github.com/kiran-indie-lab/${item.repoName}`,
      description: item.shortDescription,
      defaultBranch: "main",
      stargazersCount: 140 + idx * 35,
      lastSyncedAt: /* @__PURE__ */ new Date(),
      syncStatus: "success"
    }).onConflictDoNothing();
    await db.insert(appVerifications).values({
      appId: insertedApp.id,
      githubConnected: true,
      repositoryVerified: true,
      platformReviewed: true,
      reviewNotes: "Demo listing verified for preview",
      reviewedAt: /* @__PURE__ */ new Date()
    }).onConflictDoNothing();
    if (idx === 0 || idx === 1) {
      await db.insert(featuredApps).values({
        appId: insertedApp.id,
        position: idx + 1,
        label: idx === 0 ? "Editor Pick" : "New Release"
      }).onConflictDoNothing();
    }
    for (const tSlug of item.tagSlugs) {
      if (tagIds[tSlug]) {
        await db.insert(appTags).values({ appId: insertedApp.id, tagId: tagIds[tSlug] }).onConflictDoNothing();
      }
    }
    await db.insert(appScreenshots).values([
      {
        appId: insertedApp.id,
        imageUrl: `svg://preview/${item.slug}/1`,
        caption: "Primary workspace view",
        sortOrder: 1
      },
      {
        appId: insertedApp.id,
        imageUrl: `svg://preview/${item.slug}/2`,
        caption: "Release checksum inspector",
        sortOrder: 2
      }
    ]).onConflictDoNothing();
    for (let rIdx = 0; rIdx < item.releaseTags.length; rIdx++) {
      const ver = item.releaseTags[rIdx];
      const githubReleaseId = item.repoId * 100 + rIdx + 1;
      const [rel] = await db.insert(releases).values({
        appId: insertedApp.id,
        githubReleaseId,
        tagName: `v${ver}`,
        releaseName: `${item.name} v${ver}`,
        releaseNotes: `### What's New in v${ver}
- Improved release metadata parsing and offline reliability
- Reduced APK size and updated target SDK compatibility
- Fixed layout spacing on compact Android viewports`,
        publishedAt: new Date(Date.now() - rIdx * 864e5 * 14),
        githubReleaseUrl: `https://github.com/kiran-indie-lab/${item.repoName}/releases/tag/v${ver}`,
        isPrerelease: false,
        isDraft: false,
        isLatest: rIdx === 0
      }).onConflictDoNothing().returning();
      if (!rel) continue;
      const shaSuffix = `${item.repoId}${rIdx}`.padEnd(64, "a9f4c2b8103e7d56").slice(0, 64);
      const certFingerprint = `${item.repoId}cert`.padEnd(64, "4d2a9f10bc88e137").slice(0, 64);
      await db.insert(apkAssets).values([
        {
          releaseId: rel.id,
          githubAssetId: githubReleaseId * 10 + 1,
          fileName: `${item.repoName}-v${ver}-universal.apk`,
          downloadUrl: `https://github.com/kiran-indie-lab/${item.repoName}/releases/download/v${ver}/${item.repoName}-v${ver}-universal.apk`,
          sizeBytes: 1842e4 - rIdx * 35e4,
          apkFileSha256: shaSuffix,
          signingCertificateSha256: certFingerprint,
          packageName: item.packageName,
          versionName: ver,
          versionCode: Math.max(1, item.latestVersionCode - rIdx * 2),
          minSdk: 24,
          targetSdk: 35,
          architecture: "universal"
        },
        {
          releaseId: rel.id,
          githubAssetId: githubReleaseId * 10 + 2,
          fileName: `${item.repoName}-v${ver}-arm64-v8a.apk`,
          downloadUrl: `https://github.com/kiran-indie-lab/${item.repoName}/releases/download/v${ver}/${item.repoName}-v${ver}-arm64-v8a.apk`,
          sizeBytes: 1218e4 - rIdx * 22e4,
          apkFileSha256: `${shaSuffix.slice(0, 60)}8a64`,
          signingCertificateSha256: certFingerprint,
          packageName: item.packageName,
          versionName: ver,
          versionCode: Math.max(1, item.latestVersionCode - rIdx * 2),
          minSdk: 24,
          targetSdk: 35,
          architecture: "arm64-v8a"
        }
      ]).onConflictDoNothing();
    }
  }
}

// src/server/apkMetadata.ts
import crypto from "node:crypto";
import { Readable } from "node:stream";
var ALLOWED_GITHUB_HOSTS = /* @__PURE__ */ new Set([
  "github.com",
  "api.github.com",
  "objects.githubusercontent.com",
  "release-assets.githubusercontent.com",
  "github-releases.githubusercontent.com"
]);
var IGNORED_EXTENSIONS = [
  ".aab",
  ".zip",
  ".tar.gz",
  ".tgz",
  ".sha256",
  ".sha512",
  ".md5",
  ".asc",
  ".sig",
  ".txt",
  ".json",
  ".dm",
  ".idsig",
  ".apk.idsig"
];
function isSupportedApkAsset(fileName) {
  const lower = fileName.trim().toLowerCase();
  if (!lower.endsWith(".apk")) return false;
  if (lower.includes("mapping") || lower.includes("symbols") || lower.includes("debug-symbols")) {
    return false;
  }
  for (const ext of IGNORED_EXTENSIONS) {
    if (lower.endsWith(ext)) return false;
  }
  return true;
}
function detectArchitecture(fileName) {
  const lower = fileName.toLowerCase();
  if (lower.includes("arm64-v8a") || lower.includes("arm64") || lower.includes("aarch64")) {
    return "arm64-v8a";
  }
  if (lower.includes("armeabi-v7a") || lower.includes("armv7") || lower.includes("armeabi")) {
    return "armeabi-v7a";
  }
  if (lower.includes("x86_64") || lower.includes("amd64")) {
    return "x86_64";
  }
  if (lower.includes("x86")) {
    return "x86";
  }
  return "universal";
}
function parseVersionInfo(tagName, fileName) {
  const cleanedTag = tagName.replace(/^v/i, "").trim();
  const match = cleanedTag.match(/(\d+)\.(\d+)(?:\.(\d+))?/);
  if (match) {
    const major = parseInt(match[1], 10);
    const minor = parseInt(match[2], 10);
    const patch = match[3] ? parseInt(match[3], 10) : 0;
    const versionCode = major * 1e4 + minor * 100 + patch;
    return { versionName: cleanedTag, versionCode };
  }
  if (fileName) {
    const fileMatch = fileName.match(/(\d+)\.(\d+)(?:\.(\d+))?/);
    if (fileMatch) {
      const major = parseInt(fileMatch[1], 10);
      const minor = parseInt(fileMatch[2], 10);
      const patch = fileMatch[3] ? parseInt(fileMatch[3], 10) : 0;
      return { versionName: fileMatch[0], versionCode: major * 1e4 + minor * 100 + patch };
    }
  }
  return { versionName: cleanedTag || "1.0.0", versionCode: 1 };
}
function isTrustedGitHubDownloadUrl(rawUrl) {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== "https:") return false;
    return ALLOWED_GITHUB_HOSTS.has(parsed.hostname.toLowerCase());
  } catch {
    return false;
  }
}
function extractSha256FromGitHubDigest(digest) {
  if (!digest || typeof digest !== "string") return "";
  const cleaned = digest.trim().toLowerCase();
  if (cleaned.startsWith("sha256:")) {
    const hex = cleaned.slice("sha256:".length);
    if (/^[0-9a-f]{64}$/.test(hex)) return hex;
  }
  if (/^[0-9a-f]{64}$/.test(cleaned)) return cleaned;
  return "";
}
async function computeRemoteApkSha256(downloadUrl, sizeBytes, githubToken) {
  if (!isTrustedGitHubDownloadUrl(downloadUrl)) {
    return "";
  }
  if (sizeBytes > 180 * 1024 * 1024) {
    return "";
  }
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 25e3);
  try {
    const headers = {
      "User-Agent": "APKHub-Verifier/1.0",
      Accept: "application/octet-stream"
    };
    if (githubToken) {
      headers.Authorization = `Bearer ${githubToken}`;
    }
    const response = await fetch(downloadUrl, {
      headers,
      redirect: "follow",
      signal: controller.signal
    });
    if (!response.ok || !response.body) {
      return "";
    }
    if (response.url && !isTrustedGitHubDownloadUrl(response.url)) {
      return "";
    }
    const hash = crypto.createHash("sha256");
    const nodeStream = Readable.fromWeb(response.body);
    for await (const chunk of nodeStream) {
      hash.update(chunk);
    }
    return hash.digest("hex");
  } catch {
    return "";
  } finally {
    clearTimeout(timeout);
  }
}

// src/server/crypto.ts
import crypto2 from "node:crypto";
var EPHEMERAL_KEY = crypto2.randomBytes(32);
function getSecretKey() {
  const raw = process.env.SESSION_SECRET || process.env.SQL_PASSWORD || "";
  if (raw.length >= 16) {
    return crypto2.createHash("sha256").update(raw).digest();
  }
  return EPHEMERAL_KEY;
}
function encryptSecret(plaintext) {
  if (!plaintext) return "";
  const key = getSecretKey();
  const iv = crypto2.randomBytes(12);
  const cipher = crypto2.createCipheriv("aes-256-gcm", key, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString("hex")}:${tag.toString("hex")}:${encrypted.toString("hex")}`;
}
function decryptSecret(ciphertext) {
  if (!ciphertext) return "";
  const parts = ciphertext.split(":");
  if (parts.length !== 3) return "";
  try {
    const key = getSecretKey();
    const iv = Buffer.from(parts[0], "hex");
    const tag = Buffer.from(parts[1], "hex");
    const encrypted = Buffer.from(parts[2], "hex");
    const dec = crypto2.createDecipheriv("aes-256-gcm", key, iv);
    dec.setAuthTag(tag);
    return Buffer.concat([dec.update(encrypted), dec.final()]).toString("utf8");
  } catch {
    return "";
  }
}
function hashIpAddress(ip) {
  return crypto2.createHmac("sha256", getSecretKey()).update(ip || "unknown").digest("hex").slice(0, 24);
}
function signSessionToken(payload, ttlSeconds = 60 * 60 * 24 * 7) {
  const full = {
    ...payload,
    exp: Math.floor(Date.now() / 1e3) + ttlSeconds
  };
  const encoded = Buffer.from(JSON.stringify(full), "utf8").toString("base64url");
  const sig = crypto2.createHmac("sha256", getSecretKey()).update(encoded).digest("base64url");
  return `${encoded}.${sig}`;
}
function verifySessionToken(token) {
  if (!token || !token.includes(".")) return null;
  const [encoded, sig] = token.split(".");
  if (!encoded || !sig) return null;
  const expected = crypto2.createHmac("sha256", getSecretKey()).update(encoded).digest("base64url");
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expected);
  if (sigBuf.length !== expBuf.length || !crypto2.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }
  try {
    const parsed = JSON.parse(Buffer.from(encoded, "base64url").toString("utf8"));
    if (!parsed.exp || parsed.exp < Math.floor(Date.now() / 1e3)) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}
function createOAuthState(userId) {
  const nonce = crypto2.randomBytes(16).toString("hex");
  const payload = {
    nonce,
    userId: userId ?? null,
    exp: Math.floor(Date.now() / 1e3) + 600
  };
  const encoded = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const sig = crypto2.createHmac("sha256", getSecretKey()).update(encoded).digest("base64url");
  return `${encoded}.${sig}`;
}
function verifyOAuthState(state) {
  if (!state || !state.includes(".")) return { valid: false, userId: null };
  const [encoded, sig] = state.split(".");
  if (!encoded || !sig) return { valid: false, userId: null };
  const expected = crypto2.createHmac("sha256", getSecretKey()).update(encoded).digest("base64url");
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expected);
  if (sigBuf.length !== expBuf.length || !crypto2.timingSafeEqual(sigBuf, expBuf)) {
    return { valid: false, userId: null };
  }
  try {
    const parsed = JSON.parse(Buffer.from(encoded, "base64url").toString("utf8"));
    if (!parsed.exp || parsed.exp < Math.floor(Date.now() / 1e3)) {
      return { valid: false, userId: null };
    }
    return { valid: true, userId: parsed.userId ?? null };
  } catch {
    return { valid: false, userId: null };
  }
}
function verifyGitHubWebhookSignature(rawBody, signatureHeader, secret) {
  if (!signatureHeader || !secret) return false;
  if (!signatureHeader.startsWith("sha256=")) return false;
  const expected = "sha256=" + crypto2.createHmac("sha256", secret).update(rawBody).digest("hex");
  const providedBuf = Buffer.from(signatureHeader, "utf8");
  const expectedBuf = Buffer.from(expected, "utf8");
  if (providedBuf.length !== expectedBuf.length) return false;
  return crypto2.timingSafeEqual(providedBuf, expectedBuf);
}

// src/server/rateLimit.ts
var buckets = /* @__PURE__ */ new Map();
function createRateLimiter(options) {
  return (req, res, next) => {
    const now = Date.now();
    const clientIp = (typeof req.headers["x-forwarded-for"] === "string" ? req.headers["x-forwarded-for"].split(",")[0]?.trim() : void 0) || req.ip || "unknown";
    const key = `${options.keyPrefix}:${clientIp}`;
    const existing = buckets.get(key);
    if (!existing || existing.resetAt <= now) {
      buckets.set(key, { count: 1, resetAt: now + options.windowMs });
      res.setHeader("X-RateLimit-Remaining", String(options.maxRequests - 1));
      return next();
    }
    if (existing.count >= options.maxRequests) {
      const retryAfter = Math.ceil((existing.resetAt - now) / 1e3);
      res.setHeader("Retry-After", String(retryAfter));
      return res.status(429).json({
        error: "Rate limit exceeded. Please wait before trying again.",
        retryAfterSeconds: retryAfter
      });
    }
    existing.count += 1;
    res.setHeader("X-RateLimit-Remaining", String(Math.max(0, options.maxRequests - existing.count)));
    return next();
  };
}

// src/server/authMiddleware.ts
import { eq as eq2 } from "drizzle-orm";

// src/lib/firebase-admin.ts
import crypto3 from "node:crypto";

// firebase-applet-config.json
var firebase_applet_config_default = {
  projectId: "fabled-yardage-j5xj8",
  appId: "1:99546287685:web:1ef639664f24dd4e5d1d2c",
  apiKey: "AIzaSyCuIeEoQJhmjiEfoxi4aCBD_zhxMDJ-wH0",
  authDomain: "fabled-yardage-j5xj8.firebaseapp.com",
  storageBucket: "fabled-yardage-j5xj8.firebasestorage.app",
  messagingSenderId: "99546287685",
  measurementId: "",
  oAuthClientId: "99546287685-spsvcmjk350mc46n47qhffjuamg70qlv.apps.googleusercontent.com",
  recaptchaSiteKey: ""
};

// src/lib/firebase-admin.ts
var FIREBASE_CERTS_URL = "https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com";
var certCache = null;
function parseMaxAgeSeconds(cacheControl) {
  if (!cacheControl) return 300;
  const match = cacheControl.match(/max-age=(\d+)/i);
  if (!match) return 300;
  const parsed = Number.parseInt(match[1], 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 300;
}
async function fetchFirebasePublicCerts(forceRefresh = false) {
  const now = Date.now();
  if (!forceRefresh && certCache && certCache.expiresAt > now) {
    return certCache.certs;
  }
  const res = await fetch(FIREBASE_CERTS_URL, {
    headers: { Accept: "application/json" }
  });
  if (!res.ok) {
    throw new Error(`Failed to fetch Firebase public certificates (${res.status})`);
  }
  const certs = await res.json();
  const maxAge = parseMaxAgeSeconds(res.headers.get("cache-control"));
  certCache = {
    certs,
    expiresAt: now + maxAge * 1e3
  };
  return certs;
}
async function verifyFirebaseIdToken(idToken) {
  if (!idToken || typeof idToken !== "string") {
    throw new Error("Firebase ID token is required.");
  }
  const parts = idToken.split(".");
  if (parts.length !== 3) {
    throw new Error("Invalid Firebase ID token format.");
  }
  const [headerB64, payloadB64, signatureB64] = parts;
  if (!headerB64 || !payloadB64 || !signatureB64) {
    throw new Error("Malformed Firebase ID token segments.");
  }
  const header = JSON.parse(Buffer.from(headerB64, "base64url").toString("utf8"));
  if (header.alg !== "RS256") {
    throw new Error("Unsupported Firebase token algorithm.");
  }
  if (!header.kid || typeof header.kid !== "string") {
    throw new Error("Firebase ID token missing key identifier.");
  }
  let certs = await fetchFirebasePublicCerts(false);
  let cert = certs[header.kid];
  if (!cert) {
    certs = await fetchFirebasePublicCerts(true);
    cert = certs[header.kid];
  }
  if (!cert) {
    throw new Error("Unknown Firebase token signing key.");
  }
  const verifier = crypto3.createVerify("RSA-SHA256");
  verifier.update(`${headerB64}.${payloadB64}`);
  verifier.end();
  const signatureValid = verifier.verify(cert, Buffer.from(signatureB64, "base64url"));
  if (!signatureValid) {
    throw new Error("Invalid Firebase ID token signature.");
  }
  const payload = JSON.parse(Buffer.from(payloadB64, "base64url").toString("utf8"));
  const projectId = firebase_applet_config_default.projectId;
  const nowSeconds = Math.floor(Date.now() / 1e3);
  if (payload.aud !== projectId) {
    throw new Error("Firebase token audience mismatch.");
  }
  if (payload.iss !== `https://securetoken.google.com/${projectId}`) {
    throw new Error("Firebase token issuer mismatch.");
  }
  if (typeof payload.exp !== "number" || payload.exp <= nowSeconds) {
    throw new Error("Firebase ID token has expired.");
  }
  if (typeof payload.iat !== "number" || payload.iat > nowSeconds + 300) {
    throw new Error("Firebase ID token issued-at claim is invalid.");
  }
  if (typeof payload.auth_time === "number" && payload.auth_time > nowSeconds + 300) {
    throw new Error("Firebase ID token auth_time claim is invalid.");
  }
  if (!payload.sub || typeof payload.sub !== "string" || payload.sub.length > 128) {
    throw new Error("Firebase ID token subject claim is invalid.");
  }
  return {
    uid: payload.sub,
    email: typeof payload.email === "string" ? payload.email : void 0,
    name: typeof payload.name === "string" ? payload.name : void 0,
    picture: typeof payload.picture === "string" ? payload.picture : void 0
  };
}

// src/server/authMiddleware.ts
var DEFAULT_ADMIN_EMAILS = ["king.khan648k@gmail.com"];
function isAdminEmail(email) {
  const configured = (process.env.ADMIN_EMAILS || "").split(",").map((s) => s.trim().toLowerCase()).filter(Boolean);
  const all = /* @__PURE__ */ new Set([...DEFAULT_ADMIN_EMAILS, ...configured]);
  return all.has(email.trim().toLowerCase());
}
async function syncFirebaseUserToDb(params) {
  const shouldBeAdmin = isAdminEmail(params.email);
  const existing = await db.select().from(users).where(eq2(users.uid, params.uid));
  const targetRole = existing[0]?.role === "admin" || shouldBeAdmin ? "admin" : existing[0]?.role || "developer";
  const [upserted] = await db.insert(users).values({
    uid: params.uid,
    email: params.email,
    name: params.name || params.email.split("@")[0] || "Developer",
    avatarUrl: params.avatarUrl || "",
    role: targetRole
  }).onConflictDoUpdate({
    target: users.uid,
    set: {
      email: params.email,
      name: params.name || existing[0]?.name || params.email.split("@")[0] || "Developer",
      avatarUrl: params.avatarUrl || existing[0]?.avatarUrl || "",
      role: targetRole,
      updatedAt: /* @__PURE__ */ new Date()
    }
  }).returning();
  const existingDev = await db.select().from(developers).where(eq2(developers.userId, upserted.id));
  if (!existingDev[0]) {
    const baseUsername = (params.email.split("@")[0] || `dev-${upserted.id}`).toLowerCase().replace(/[^a-z0-9-]+/g, "-").replace(/^-|-$/g, "") || `dev-${upserted.id}`;
    let candidate = baseUsername;
    const collision = await db.select().from(developers).where(eq2(developers.username, candidate));
    if (collision[0]) {
      candidate = `${baseUsername}-${upserted.id}`;
    }
    await db.insert(developers).values({
      userId: upserted.id,
      username: candidate,
      displayName: upserted.name || candidate,
      avatarUrl: upserted.avatarUrl
    }).onConflictDoNothing();
  }
  return upserted;
}
async function hydrateUser(userId) {
  const [userRow] = await db.select().from(users).where(eq2(users.id, userId));
  if (!userRow) return null;
  const [devRow] = await db.select().from(developers).where(eq2(developers.userId, userRow.id));
  const [ghRow] = await db.select().from(githubAccounts).where(eq2(githubAccounts.userId, userRow.id));
  return {
    id: userRow.id,
    uid: userRow.uid,
    email: userRow.email,
    name: userRow.name,
    avatarUrl: userRow.avatarUrl,
    role: userRow.role,
    isSuspended: userRow.isSuspended,
    developerId: devRow?.id ?? null,
    developerUsername: devRow?.username ?? null,
    githubConnected: Boolean(ghRow),
    githubLogin: ghRow?.githubLogin ?? null
  };
}
async function resolveUserFromRequest(req) {
  const authHeader = req.headers.authorization;
  const bearerToken = authHeader && authHeader.startsWith("Bearer ") ? authHeader.slice("Bearer ".length).trim() : "";
  const cookieToken = typeof req.cookies?.apkhub_session === "string" ? req.cookies.apkhub_session : "";
  const candidateSessionToken = bearerToken || cookieToken;
  if (candidateSessionToken) {
    const session = verifySessionToken(candidateSessionToken);
    if (session) {
      return hydrateUser(session.userId);
    }
  }
  if (bearerToken) {
    try {
      const decoded = await verifyFirebaseIdToken(bearerToken);
      const userRow = await syncFirebaseUserToDb({
        uid: decoded.uid,
        email: decoded.email || `${decoded.uid}@firebase.local`,
        name: decoded.name || "",
        avatarUrl: decoded.picture || ""
      });
      return hydrateUser(userRow.id);
    } catch {
      return null;
    }
  }
  return null;
}
async function optionalAuth(req, _res, next) {
  try {
    const user = await resolveUserFromRequest(req);
    if (user) req.currentUser = user;
  } catch {
  }
  next();
}
async function requireAuth(req, res, next) {
  try {
    const user = await resolveUserFromRequest(req);
    if (!user) {
      return res.status(401).json({ error: "Authentication required. Please sign in to continue." });
    }
    if (user.isSuspended) {
      return res.status(403).json({ error: "This account has been suspended by an administrator." });
    }
    req.currentUser = user;
    return next();
  } catch (error) {
    console.error("Auth middleware error:", error);
    return res.status(401).json({ error: "Authentication verification failed." });
  }
}
function requireAdmin(req, res, next) {
  if (!req.currentUser) {
    return res.status(401).json({ error: "Authentication required." });
  }
  if (req.currentUser.role !== "admin") {
    return res.status(403).json({ error: "Administrator privileges required." });
  }
  return next();
}

// src/server/routes/publicRoutes.ts
var { Router } = express;
var publicRoutes = Router();
var trackRateLimiter = createRateLimiter({
  windowMs: 60 * 1e3,
  maxRequests: 30,
  keyPrefix: "download-track"
});
var reportRateLimiter = createRateLimiter({
  windowMs: 10 * 60 * 1e3,
  maxRequests: 10,
  keyPrefix: "report-submit"
});
publicRoutes.use((_req, res, next) => {
  if (!process.env.SQL_HOST) {
    return res.status(503).json({
      error: "Database is not configured yet. Add SQL_HOST, SQL_DB_NAME, SQL_USER, and SQL_PASSWORD in Vercel Environment Variables and push the Drizzle schema."
    });
  }
  return next();
});
async function serializeAppCards(appRows) {
  if (appRows.length === 0) return [];
  const appIds = appRows.map((a) => a.id);
  const devIds = [...new Set(appRows.map((a) => a.developerId))];
  const catIds = [...new Set(appRows.map((a) => a.categoryId).filter((v) => v !== null))];
  const [devRows, catRows, verRows, featRows, tagLinks] = await Promise.all([
    db.select().from(developers).where(inArray(developers.id, devIds)),
    catIds.length ? db.select().from(categories).where(inArray(categories.id, catIds)) : Promise.resolve([]),
    db.select().from(appVerifications).where(inArray(appVerifications.appId, appIds)),
    db.select().from(featuredApps).where(inArray(featuredApps.appId, appIds)),
    db.select({
      appId: appTags.appId,
      name: tags.name,
      slug: tags.slug
    }).from(appTags).innerJoin(tags, eq3(appTags.tagId, tags.id)).where(inArray(appTags.appId, appIds))
  ]);
  const devMap = new Map(devRows.map((d) => [d.id, d]));
  const catMap = new Map(catRows.map((c) => [c.id, c]));
  const verMap = new Map(verRows.map((v) => [v.appId, v]));
  const featMap = new Map(featRows.map((f) => [f.appId, f]));
  return appRows.map((app2) => {
    const dev = devMap.get(app2.developerId);
    const cat = app2.categoryId ? catMap.get(app2.categoryId) : void 0;
    const ver = verMap.get(app2.id);
    const feat = featMap.get(app2.id);
    const appTagList = tagLinks.filter((t) => t.appId === app2.id).map((t) => ({ name: t.name, slug: t.slug }));
    return {
      id: app2.id,
      slug: app2.slug,
      name: app2.name,
      packageName: app2.packageName,
      shortDescription: app2.shortDescription,
      iconUrl: app2.iconUrl,
      latestVersionName: app2.latestVersionName,
      latestVersionCode: app2.latestVersionCode,
      downloadCount: app2.downloadCount,
      isDemo: app2.isDemo,
      publishedAt: app2.publishedAt,
      updatedAt: app2.updatedAt,
      category: cat ? { id: cat.id, name: cat.name, slug: cat.slug } : null,
      developer: dev ? {
        id: dev.id,
        username: dev.username,
        displayName: dev.displayName,
        avatarUrl: dev.avatarUrl,
        isVerified: dev.isVerified
      } : null,
      verification: {
        githubConnected: ver?.githubConnected ?? false,
        repositoryVerified: ver?.repositoryVerified ?? false,
        platformReviewed: ver?.platformReviewed ?? false
      },
      featured: feat ? { label: feat.label, position: feat.position } : null,
      tags: appTagList
    };
  });
}
publicRoutes.get("/categories", async (_req, res) => {
  try {
    if (!process.env.SQL_HOST) {
      return res.status(503).json({
        error: "Database is not configured. Add SQL_HOST, SQL_DB_NAME, SQL_USER, and SQL_PASSWORD in environment variables."
      });
    }
    await ensureSeeded();
    const rows = await db.select().from(categories).orderBy(categories.sortOrder, categories.name);
    res.json({ categories: rows });
  } catch (error) {
    console.error("GET /api/categories error:", error);
    res.status(500).json({ error: "Failed to load categories." });
  }
});
publicRoutes.get("/home", async (_req, res) => {
  try {
    if (!process.env.SQL_HOST) {
      return res.status(503).json({
        error: "Database is not configured yet. Add SQL_HOST, SQL_DB_NAME, SQL_USER, and SQL_PASSWORD in Vercel Environment Variables and push the Drizzle schema."
      });
    }
    await ensureSeeded();
    const publishedFilter = eq3(apps.status, "published");
    const [cats, newestRaw, popularRaw, recentlyUpdatedRaw, featuredRaw, featuredDevs] = await Promise.all([
      db.select().from(categories).orderBy(categories.sortOrder),
      db.select().from(apps).where(publishedFilter).orderBy(desc(apps.publishedAt), desc(apps.id)).limit(6),
      db.select().from(apps).where(publishedFilter).orderBy(desc(apps.downloadCount)).limit(6),
      db.select().from(apps).where(publishedFilter).orderBy(desc(apps.updatedAt)).limit(6),
      db.select({ app: apps }).from(featuredApps).innerJoin(apps, eq3(featuredApps.appId, apps.id)).where(publishedFilter).orderBy(featuredApps.position).limit(4),
      db.select().from(developers).where(and(eq3(developers.isSuspended, false), eq3(developers.isFeatured, true))).limit(4)
    ]);
    const [newest, popular, recentlyUpdated, featured] = await Promise.all([
      serializeAppCards(newestRaw),
      serializeAppCards(popularRaw),
      serializeAppCards(recentlyUpdatedRaw),
      serializeAppCards(featuredRaw.map((f) => f.app))
    ]);
    res.json({
      categories: cats,
      featured,
      newReleases: newest,
      recentlyUpdated,
      popularApps: popular,
      featuredDevelopers: featuredDevs.map((d) => ({
        id: d.id,
        username: d.username,
        displayName: d.displayName,
        bio: d.bio,
        avatarUrl: d.avatarUrl,
        isVerified: d.isVerified
      }))
    });
  } catch (error) {
    console.error("GET /api/home error:", error);
    res.status(500).json({ error: "Failed to load home catalog." });
  }
});
async function handleListApps(req, res) {
  try {
    await ensureSeeded();
    const q = typeof req.query.q === "string" ? req.query.q.trim() : "";
    const categorySlug = typeof req.query.category === "string" ? req.query.category.trim() : "";
    const tagSlug = typeof req.query.tag === "string" ? req.query.tag.trim() : "";
    const sort = typeof req.query.sort === "string" ? req.query.sort : "newest";
    const page = Math.max(1, parseInt(String(req.query.page || "1"), 10) || 1);
    const limit = Math.min(48, Math.max(1, parseInt(String(req.query.limit || "18"), 10) || 18));
    const offset = (page - 1) * limit;
    const conditions = [eq3(apps.status, "published")];
    if (categorySlug) {
      const [cat] = await db.select().from(categories).where(eq3(categories.slug, categorySlug));
      if (!cat) {
        return res.json({ apps: [], total: 0, page, limit, hasMore: false });
      }
      conditions.push(eq3(apps.categoryId, cat.id));
    }
    if (tagSlug) {
      const [tagRow] = await db.select().from(tags).where(eq3(tags.slug, tagSlug));
      if (!tagRow) {
        return res.json({ apps: [], total: 0, page, limit, hasMore: false });
      }
      const linked = await db.select({ appId: appTags.appId }).from(appTags).where(eq3(appTags.tagId, tagRow.id));
      const ids = linked.map((l) => l.appId);
      if (ids.length === 0) {
        return res.json({ apps: [], total: 0, page, limit, hasMore: false });
      }
      conditions.push(inArray(apps.id, ids));
    }
    if (q) {
      const pattern = `%${q}%`;
      const matchingDevs = await db.select({ id: developers.id }).from(developers).where(or(ilike(developers.displayName, pattern), ilike(developers.username, pattern)));
      const matchingTags = await db.select({ appId: appTags.appId }).from(appTags).innerJoin(tags, eq3(appTags.tagId, tags.id)).where(ilike(tags.name, pattern));
      const searchBranches = [
        ilike(apps.name, pattern),
        ilike(apps.shortDescription, pattern),
        ilike(apps.packageName, pattern)
      ];
      if (matchingDevs.length > 0) {
        searchBranches.push(inArray(apps.developerId, matchingDevs.map((d) => d.id)));
      }
      if (matchingTags.length > 0) {
        searchBranches.push(inArray(apps.id, matchingTags.map((t) => t.appId)));
      }
      const combined = or(...searchBranches);
      if (combined) conditions.push(combined);
    }
    const orderBy = sort === "popular" ? desc(apps.downloadCount) : sort === "updated" ? desc(apps.updatedAt) : desc(apps.publishedAt);
    const whereExpr = conditions.length === 1 ? conditions[0] : and(...conditions);
    const [totalRow] = await db.select({ count: sql`count(*)::int` }).from(apps).where(whereExpr);
    const total = totalRow?.count ?? 0;
    const rows = await db.select().from(apps).where(whereExpr).orderBy(orderBy, desc(apps.id)).limit(limit).offset(offset);
    const serialized = await serializeAppCards(rows);
    res.json({
      apps: serialized,
      total,
      page,
      limit,
      hasMore: offset + serialized.length < total
    });
  } catch (error) {
    console.error("GET /api/apps error:", error);
    res.status(500).json({ error: "Failed to search applications." });
  }
}
publicRoutes.get("/apps", handleListApps);
publicRoutes.get("/search", handleListApps);
publicRoutes.get("/apps/:slug", async (req, res) => {
  try {
    await ensureSeeded();
    const { slug } = req.params;
    const [appRow] = await db.select().from(apps).where(eq3(apps.slug, slug));
    if (!appRow || appRow.status !== "published") {
      return res.status(404).json({ error: "Application not found." });
    }
    const [devRows, catRows, repoRows, verRows, screenshotRows, tagRows, releaseRows] = await Promise.all([
      db.select().from(developers).where(eq3(developers.id, appRow.developerId)),
      appRow.categoryId ? db.select().from(categories).where(eq3(categories.id, appRow.categoryId)) : Promise.resolve([]),
      db.select().from(appRepositories).where(eq3(appRepositories.appId, appRow.id)),
      db.select().from(appVerifications).where(eq3(appVerifications.appId, appRow.id)),
      db.select().from(appScreenshots).where(eq3(appScreenshots.appId, appRow.id)).orderBy(appScreenshots.sortOrder),
      db.select({ name: tags.name, slug: tags.slug }).from(appTags).innerJoin(tags, eq3(appTags.tagId, tags.id)).where(eq3(appTags.appId, appRow.id)),
      db.select().from(releases).where(and(eq3(releases.appId, appRow.id), eq3(releases.isDraft, false))).orderBy(desc(releases.isLatest), desc(releases.publishedAt), desc(releases.id))
    ]);
    const releaseIds = releaseRows.map((r) => r.id);
    const assetRows = releaseIds.length ? await db.select().from(apkAssets).where(inArray(apkAssets.releaseId, releaseIds)) : [];
    const releasesWithAssets = releaseRows.map((rel) => ({
      id: rel.id,
      tagName: rel.tagName,
      releaseName: rel.releaseName,
      releaseNotes: rel.releaseNotes,
      publishedAt: rel.publishedAt,
      githubReleaseUrl: rel.githubReleaseUrl,
      isPrerelease: rel.isPrerelease,
      isDeletedUpstream: rel.isDeletedUpstream,
      isLatest: rel.isLatest,
      assets: assetRows.filter((a) => a.releaseId === rel.id).map((a) => ({
        id: a.id,
        fileName: a.fileName,
        downloadUrl: a.downloadUrl,
        sizeBytes: a.sizeBytes,
        apkFileSha256: a.apkFileSha256,
        signingCertificateSha256: a.signingCertificateSha256,
        signingIdentityChanged: a.signingIdentityChanged,
        packageName: a.packageName,
        versionName: a.versionName,
        versionCode: a.versionCode,
        minSdk: a.minSdk,
        targetSdk: a.targetSdk,
        architecture: a.architecture
      }))
    }));
    const dev = devRows[0];
    const repo = repoRows[0];
    const ver = verRows[0];
    res.json({
      app: {
        id: appRow.id,
        slug: appRow.slug,
        name: appRow.name,
        packageName: appRow.packageName,
        shortDescription: appRow.shortDescription,
        fullDescription: appRow.fullDescription,
        iconUrl: appRow.iconUrl,
        websiteUrl: appRow.websiteUrl,
        privacyPolicyUrl: appRow.privacyPolicyUrl,
        supportUrl: appRow.supportUrl,
        isDemo: appRow.isDemo,
        latestVersionName: appRow.latestVersionName,
        latestVersionCode: appRow.latestVersionCode,
        downloadCount: appRow.downloadCount,
        publishedAt: appRow.publishedAt,
        updatedAt: appRow.updatedAt,
        category: catRows[0] ? { id: catRows[0].id, name: catRows[0].name, slug: catRows[0].slug } : null,
        developer: dev ? {
          id: dev.id,
          username: dev.username,
          displayName: dev.displayName,
          bio: dev.bio,
          websiteUrl: dev.websiteUrl,
          avatarUrl: dev.avatarUrl,
          isVerified: dev.isVerified
        } : null,
        repository: repo ? {
          fullName: repo.fullName,
          htmlUrl: repo.htmlUrl,
          stargazersCount: repo.stargazersCount,
          defaultBranch: repo.defaultBranch,
          lastSyncedAt: repo.lastSyncedAt
        } : null,
        verification: {
          githubConnected: ver?.githubConnected ?? false,
          repositoryVerified: ver?.repositoryVerified ?? false,
          platformReviewed: ver?.platformReviewed ?? false
        },
        screenshots: screenshotRows,
        tags: tagRows,
        releases: releasesWithAssets
      }
    });
  } catch (error) {
    console.error("GET /api/apps/:slug error:", error);
    res.status(500).json({ error: "Failed to load application details." });
  }
});
publicRoutes.get("/apps/:slug/releases", async (req, res) => {
  try {
    await ensureSeeded();
    const [appRow] = await db.select().from(apps).where(eq3(apps.slug, req.params.slug));
    if (!appRow || appRow.status !== "published") {
      return res.status(404).json({ error: "Application not found." });
    }
    const releaseRows = await db.select().from(releases).where(and(eq3(releases.appId, appRow.id), eq3(releases.isDraft, false))).orderBy(desc(releases.isLatest), desc(releases.publishedAt), desc(releases.id));
    const releaseIds = releaseRows.map((r) => r.id);
    const assetRows = releaseIds.length ? await db.select().from(apkAssets).where(inArray(apkAssets.releaseId, releaseIds)) : [];
    res.json({
      appSlug: appRow.slug,
      packageName: appRow.packageName,
      latestVersionName: appRow.latestVersionName,
      latestVersionCode: appRow.latestVersionCode,
      releases: releaseRows.map((r) => ({
        ...r,
        assets: assetRows.filter((a) => a.releaseId === r.id)
      }))
    });
  } catch (error) {
    console.error("GET /api/apps/:slug/releases error:", error);
    res.status(500).json({ error: "Failed to load release history." });
  }
});
publicRoutes.get("/developers/:username", async (req, res) => {
  try {
    await ensureSeeded();
    const [dev] = await db.select().from(developers).where(eq3(developers.username, req.params.username));
    if (!dev || dev.isSuspended) {
      return res.status(404).json({ error: "Developer profile not found." });
    }
    const [devVer, devApps] = await Promise.all([
      db.select().from(developerVerifications).where(eq3(developerVerifications.developerId, dev.id)),
      db.select().from(apps).where(and(eq3(apps.developerId, dev.id), eq3(apps.status, "published"))).orderBy(desc(apps.updatedAt))
    ]);
    const serializedApps = await serializeAppCards(devApps);
    res.json({
      developer: {
        id: dev.id,
        username: dev.username,
        displayName: dev.displayName,
        bio: dev.bio,
        websiteUrl: dev.websiteUrl,
        avatarUrl: dev.avatarUrl,
        isVerified: dev.isVerified,
        createdAt: dev.createdAt,
        verification: {
          githubConnected: devVer[0]?.githubConnected ?? false,
          identityVerified: devVer[0]?.identityVerified ?? false
        }
      },
      apps: serializedApps
    });
  } catch (error) {
    console.error("GET /api/developers/:username error:", error);
    res.status(500).json({ error: "Failed to load developer profile." });
  }
});
publicRoutes.post("/downloads/track", trackRateLimiter, async (req, res) => {
  try {
    const assetId = Number(req.body?.assetId);
    if (!Number.isInteger(assetId) || assetId <= 0) {
      return res.status(400).json({ error: "Valid assetId is required." });
    }
    const [asset] = await db.select().from(apkAssets).where(eq3(apkAssets.id, assetId));
    if (!asset) {
      return res.status(404).json({ error: "APK asset not found." });
    }
    const [rel] = await db.select().from(releases).where(eq3(releases.id, asset.releaseId));
    if (!rel || rel.isDeletedUpstream) {
      return res.status(410).json({ error: "This release has been removed on GitHub and is no longer available." });
    }
    const [appRow] = await db.select().from(apps).where(eq3(apps.id, rel.appId));
    if (!appRow || appRow.status !== "published") {
      return res.status(404).json({ error: "Application is unavailable." });
    }
    if (!isTrustedGitHubDownloadUrl(asset.downloadUrl)) {
      return res.status(400).json({ error: "Invalid release asset source URL." });
    }
    const ip = (typeof req.headers["x-forwarded-for"] === "string" ? req.headers["x-forwarded-for"].split(",")[0]?.trim() : void 0) || req.ip || "unknown";
    const ua = String(req.headers["user-agent"] || "").toLowerCase();
    const uaFamily = ua.includes("android") ? "android" : ua.includes("iphone") || ua.includes("ipad") ? "ios" : ua.includes("windows") || ua.includes("macintosh") || ua.includes("linux") ? "desktop" : "other";
    await db.insert(downloads).values({
      appId: appRow.id,
      releaseId: rel.id,
      assetId: asset.id,
      eventType: "download_clicked",
      ipHash: hashIpAddress(ip),
      userAgentFamily: uaFamily
    });
    await db.update(apps).set({ downloadCount: sql`${apps.downloadCount} + 1` }).where(eq3(apps.id, appRow.id));
    res.json({
      downloadUrl: asset.downloadUrl,
      fileName: asset.fileName,
      sizeBytes: asset.sizeBytes,
      apkFileSha256: asset.apkFileSha256,
      isDemo: appRow.isDemo,
      source: "GitHub Release"
    });
  } catch (error) {
    console.error("POST /api/downloads/track error:", error);
    res.status(500).json({ error: "Failed to prepare download." });
  }
});
var ALLOWED_REPORT_REASONS = /* @__PURE__ */ new Set([
  "malware",
  "fake_app",
  "copyright",
  "scam",
  "broken_apk",
  "misleading",
  "other"
]);
publicRoutes.post("/reports", reportRateLimiter, optionalAuth, async (req, res) => {
  try {
    const appId = Number(req.body?.appId);
    const reason = typeof req.body?.reason === "string" ? req.body.reason.trim() : "";
    const details = typeof req.body?.details === "string" ? req.body.details.trim().slice(0, 2e3) : "";
    if (!Number.isInteger(appId) || appId <= 0) {
      return res.status(400).json({ error: "Valid appId is required." });
    }
    if (!ALLOWED_REPORT_REASONS.has(reason)) {
      return res.status(400).json({ error: "Please select a valid report reason." });
    }
    const [appRow] = await db.select().from(apps).where(eq3(apps.id, appId));
    if (!appRow) {
      return res.status(404).json({ error: "Application not found." });
    }
    const ip = (typeof req.headers["x-forwarded-for"] === "string" ? req.headers["x-forwarded-for"].split(",")[0]?.trim() : void 0) || req.ip || "unknown";
    await db.insert(reports).values({
      appId: appRow.id,
      reporterUserId: req.currentUser?.id ?? null,
      reason,
      details,
      reporterIpHash: hashIpAddress(ip),
      status: "open"
    });
    res.status(201).json({
      message: "Thanks. Your report has been received."
    });
  } catch (error) {
    console.error("POST /api/reports error:", error);
    res.status(500).json({ error: "Unable to submit report right now." });
  }
});

// src/server/routes/authRoutes.ts
import express2 from "express";
import { eq as eq4 } from "drizzle-orm";
var { Router: Router2 } = express2;
var authRoutes = Router2();
var authRateLimiter = createRateLimiter({
  windowMs: 60 * 1e3,
  maxRequests: 30,
  keyPrefix: "auth"
});
function getAppBaseUrl() {
  const envUrl = process.env.APP_URL?.trim();
  if (envUrl && envUrl !== "MY_APP_URL") {
    return envUrl.replace(/\/+$/, "");
  }
  const vercelProd = process.env.VERCEL_PROJECT_PRODUCTION_URL?.trim();
  if (vercelProd) {
    return `https://${vercelProd.replace(/^https?:\/\//, "").replace(/\/+$/, "")}`;
  }
  const vercelUrl = process.env.VERCEL_URL?.trim();
  if (vercelUrl) {
    return `https://${vercelUrl.replace(/^https?:\/\//, "").replace(/\/+$/, "")}`;
  }
  return "http://localhost:3000";
}
function getGitHubCallbackUrl() {
  return `${getAppBaseUrl()}/auth/github/callback`;
}
authRoutes.get("/me", optionalAuth, (req, res) => {
  res.json({
    user: req.currentUser ?? null,
    githubOAuthConfigured: Boolean(process.env.GITHUB_CLIENT_ID && process.env.GITHUB_CLIENT_SECRET),
    githubCallbackUrl: getGitHubCallbackUrl()
  });
});
authRoutes.post("/firebase", authRateLimiter, async (req, res) => {
  try {
    const idToken = typeof req.body?.idToken === "string" ? req.body.idToken : "";
    if (!idToken) {
      return res.status(400).json({ error: "Firebase ID token is required." });
    }
    let decoded;
    try {
      decoded = await verifyFirebaseIdToken(idToken);
    } catch (verifyErr) {
      console.error("Firebase token verification error:", verifyErr);
      return res.status(401).json({ error: "Unable to verify Google Sign-In session." });
    }
    if (!process.env.SQL_HOST) {
      return res.status(503).json({
        error: "Google Sign-In verified, but the database is not configured yet. Add SQL_HOST, SQL_DB_NAME, SQL_USER, and SQL_PASSWORD in Vercel Environment Variables."
      });
    }
    const userRow = await syncFirebaseUserToDb({
      uid: decoded.uid,
      email: decoded.email || `${decoded.uid}@firebase.local`,
      name: decoded.name || "",
      avatarUrl: decoded.picture || ""
    });
    const sessionToken = signSessionToken({
      userId: userRow.id,
      uid: userRow.uid,
      role: userRow.role
    });
    res.cookie("apkhub_session", sessionToken, {
      httpOnly: true,
      secure: true,
      sameSite: "none",
      partitioned: true,
      maxAge: 7 * 24 * 60 * 60 * 1e3
    });
    const [dev] = await db.select().from(developers).where(eq4(developers.userId, userRow.id));
    const [gh] = await db.select().from(githubAccounts).where(eq4(githubAccounts.userId, userRow.id));
    res.json({
      token: sessionToken,
      user: {
        id: userRow.id,
        uid: userRow.uid,
        email: userRow.email,
        name: userRow.name,
        avatarUrl: userRow.avatarUrl,
        role: userRow.role,
        isSuspended: userRow.isSuspended,
        developerId: dev?.id ?? null,
        developerUsername: dev?.username ?? null,
        githubConnected: Boolean(gh),
        githubLogin: gh?.githubLogin ?? null
      }
    });
  } catch (error) {
    console.error("POST /api/auth/firebase DB error:", error);
    res.status(500).json({ error: "Database error while saving your sign-in session. Verify SQL_* variables and schema." });
  }
});
authRoutes.get("/github/url", authRateLimiter, optionalAuth, (req, res) => {
  const clientId = process.env.GITHUB_CLIENT_ID?.trim();
  const clientSecret = process.env.GITHUB_CLIENT_SECRET?.trim();
  const callbackUrl = getGitHubCallbackUrl();
  if (!clientId || !clientSecret) {
    return res.json({
      configured: false,
      callbackUrl,
      message: "GitHub OAuth Client ID & Secret are not configured yet in environment secrets."
    });
  }
  const state = createOAuthState(req.currentUser?.id);
  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: callbackUrl,
    scope: "read:user user:email public_repo",
    state
  });
  res.json({
    configured: true,
    url: `https://github.com/login/oauth/authorize?${params.toString()}`,
    callbackUrl
  });
});
authRoutes.post("/github/pat", authRateLimiter, optionalAuth, async (req, res) => {
  try {
    if (!process.env.SQL_HOST) {
      return res.status(503).json({
        error: "Database is not configured yet. Add SQL_HOST, SQL_DB_NAME, SQL_USER, and SQL_PASSWORD in Vercel Environment Variables."
      });
    }
    const token = typeof req.body?.token === "string" ? req.body.token.trim() : "";
    if (!token || token.length < 10) {
      return res.status(400).json({ error: "Please provide a valid GitHub Personal Access Token." });
    }
    const ghUserRes = await fetch("https://api.github.com/user", {
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: "application/vnd.github+json",
        "User-Agent": "APKHub-Platform/1.0"
      }
    });
    if (!ghUserRes.ok) {
      return res.status(401).json({
        error: "We couldn't connect your GitHub account. Please verify your token permissions and try again."
      });
    }
    const ghUser = await ghUserRes.json();
    const scopesHeader = ghUserRes.headers.get("x-oauth-scopes") || "public_repo,read:user";
    const result = await upsertGitHubAccountForUser({
      existingUserId: req.currentUser?.id ?? null,
      ghUser,
      accessToken: token,
      scopes: scopesHeader
    });
    res.cookie("apkhub_session", result.sessionToken, {
      httpOnly: true,
      secure: true,
      sameSite: "none",
      partitioned: true,
      maxAge: 7 * 24 * 60 * 60 * 1e3
    });
    res.json({
      token: result.sessionToken,
      user: result.user
    });
  } catch (error) {
    console.error("POST /api/auth/github/pat error:", error);
    res.status(500).json({ error: "We couldn't connect your GitHub account. Please try again." });
  }
});
authRoutes.post("/logout", (_req, res) => {
  res.clearCookie("apkhub_session", {
    httpOnly: true,
    secure: true,
    sameSite: "none"
  });
  res.json({ ok: true });
});
authRoutes.post("/github/disconnect", requireAuth, async (req, res) => {
  try {
    if (!req.currentUser) return res.status(401).json({ error: "Unauthorized" });
    await db.delete(githubAccounts).where(eq4(githubAccounts.userId, req.currentUser.id));
    res.json({ ok: true });
  } catch (error) {
    console.error("Disconnect GitHub error:", error);
    res.status(500).json({ error: "Failed to disconnect GitHub account." });
  }
});
async function upsertGitHubAccountForUser(params) {
  const { ghUser, accessToken, scopes } = params;
  const email = ghUser.email || `${ghUser.login}@users.noreply.github.com`;
  const uid = `github:${ghUser.id}`;
  let targetUserId = params.existingUserId;
  let userRow;
  if (targetUserId) {
    const [found] = await db.select().from(users).where(eq4(users.id, targetUserId));
    userRow = found;
  }
  if (!userRow) {
    const [existingGh] = await db.select().from(githubAccounts).where(eq4(githubAccounts.githubUserId, ghUser.id));
    if (existingGh) {
      const [found] = await db.select().from(users).where(eq4(users.id, existingGh.userId));
      userRow = found;
    }
  }
  if (!userRow) {
    const role = isAdminEmail(email) ? "admin" : "developer";
    const [created] = await db.insert(users).values({
      uid,
      email,
      name: ghUser.name || ghUser.login,
      avatarUrl: ghUser.avatar_url || "",
      role
    }).onConflictDoUpdate({
      target: users.uid,
      set: {
        name: ghUser.name || ghUser.login,
        avatarUrl: ghUser.avatar_url || "",
        updatedAt: /* @__PURE__ */ new Date()
      }
    }).returning();
    userRow = created;
  }
  targetUserId = userRow.id;
  const [existingDev] = await db.select().from(developers).where(eq4(developers.userId, targetUserId));
  let devRow = existingDev;
  if (!devRow) {
    const cleanUsername = ghUser.login.toLowerCase().replace(/[^a-z0-9-]+/g, "-");
    const [collision] = await db.select().from(developers).where(eq4(developers.username, cleanUsername));
    const finalUsername = collision ? `${cleanUsername}-${targetUserId}` : cleanUsername;
    const [createdDev] = await db.insert(developers).values({
      userId: targetUserId,
      username: finalUsername,
      displayName: ghUser.name || ghUser.login,
      bio: ghUser.bio || "",
      avatarUrl: ghUser.avatar_url || ""
    }).returning();
    devRow = createdDev;
  }
  await db.insert(developerVerifications).values({
    developerId: devRow.id,
    githubConnected: true
  }).onConflictDoUpdate({
    target: developerVerifications.developerId,
    set: {
      githubConnected: true,
      updatedAt: /* @__PURE__ */ new Date()
    }
  });
  await db.insert(githubAccounts).values({
    userId: targetUserId,
    githubUserId: ghUser.id,
    githubLogin: ghUser.login,
    avatarUrl: ghUser.avatar_url || "",
    profileUrl: ghUser.html_url || "",
    accessTokenEncrypted: encryptSecret(accessToken),
    scopes
  }).onConflictDoUpdate({
    target: githubAccounts.userId,
    set: {
      githubUserId: ghUser.id,
      githubLogin: ghUser.login,
      avatarUrl: ghUser.avatar_url || "",
      profileUrl: ghUser.html_url || "",
      accessTokenEncrypted: encryptSecret(accessToken),
      scopes,
      updatedAt: /* @__PURE__ */ new Date()
    }
  });
  const sessionToken = signSessionToken({
    userId: userRow.id,
    uid: userRow.uid,
    role: userRow.role
  });
  return {
    sessionToken,
    user: {
      id: userRow.id,
      uid: userRow.uid,
      email: userRow.email,
      name: userRow.name,
      avatarUrl: userRow.avatarUrl,
      role: userRow.role,
      isSuspended: userRow.isSuspended,
      developerId: devRow.id,
      developerUsername: devRow.username,
      githubConnected: true,
      githubLogin: ghUser.login
    }
  };
}
async function handleGitHubOAuthCallback(req, res) {
  const code = typeof req.query.code === "string" ? req.query.code : "";
  const state = typeof req.query.state === "string" ? req.query.state : "";
  const renderResultPage = (ok, message, token) => {
    const safeMsg = message.replace(/[<>&'"]/g, "");
    const payload = {
      type: ok ? "OAUTH_AUTH_SUCCESS" : "OAUTH_AUTH_ERROR",
      token: token || null,
      error: ok ? null : safeMsg
    };
    const fallbackPath = ok ? "/dashboard" : `/login?authError=${encodeURIComponent(safeMsg)}`;
    res.status(ok ? 200 : 400).send(`<!doctype html>
<html>
  <head><title>GitHub Authentication \u2014 APKHub</title></head>
  <body style="font-family: system-ui, sans-serif; padding: 32px; text-align: center; color: #0f172a;">
    <p>${safeMsg}</p>
    <script>
      (function () {
        var data = ${JSON.stringify(payload)};
        try {
          if (typeof BroadcastChannel !== 'undefined') {
            var ch = new BroadcastChannel('apkhub_oauth');
            ch.postMessage(data);
            ch.close();
          }
        } catch (e) {}
        if (window.opener) {
          try {
            window.opener.postMessage(data, '*');
          } catch (e) {}
          window.close();
        } else {
          window.location.replace(${JSON.stringify(fallbackPath)});
        }
      })();
    </script>
  </body>
</html>`);
  };
  if (!process.env.SQL_HOST) {
    return renderResultPage(
      false,
      "Database is not configured on this deployment yet. Add SQL_HOST, SQL_DB_NAME, SQL_USER, and SQL_PASSWORD in Vercel Environment Variables."
    );
  }
  if (!code || !state) {
    return renderResultPage(false, "We couldn't connect your GitHub account. Missing authorization code.");
  }
  const stateCheck = verifyOAuthState(state);
  if (!stateCheck.valid) {
    return renderResultPage(false, "We couldn't connect your GitHub account. Invalid or expired OAuth state.");
  }
  const clientId = process.env.GITHUB_CLIENT_ID?.trim();
  const clientSecret = process.env.GITHUB_CLIENT_SECRET?.trim();
  if (!clientId || !clientSecret) {
    return renderResultPage(false, "GitHub OAuth is not configured on this server.");
  }
  try {
    const tokenRes = await fetch("https://github.com/login/oauth/access_token", {
      method: "POST",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        client_id: clientId,
        client_secret: clientSecret,
        code,
        redirect_uri: getGitHubCallbackUrl()
      })
    });
    const tokenJson = await tokenRes.json();
    if (!tokenJson.access_token) {
      return renderResultPage(false, tokenJson.error_description || "We couldn't connect your GitHub account.");
    }
    const userRes = await fetch("https://api.github.com/user", {
      headers: {
        Authorization: `Bearer ${tokenJson.access_token}`,
        Accept: "application/vnd.github+json",
        "User-Agent": "APKHub-Platform/1.0"
      }
    });
    if (!userRes.ok) {
      return renderResultPage(false, "We couldn't retrieve your GitHub profile.");
    }
    const ghUser = await userRes.json();
    if (!ghUser.email) {
      const emailsRes = await fetch("https://api.github.com/user/emails", {
        headers: {
          Authorization: `Bearer ${tokenJson.access_token}`,
          Accept: "application/vnd.github+json",
          "User-Agent": "APKHub-Platform/1.0"
        }
      });
      if (emailsRes.ok) {
        const emails = await emailsRes.json();
        const primary = emails.find((e) => e.primary && e.verified) || emails[0];
        if (primary) ghUser.email = primary.email;
      }
    }
    const result = await upsertGitHubAccountForUser({
      existingUserId: stateCheck.userId,
      ghUser,
      accessToken: tokenJson.access_token,
      scopes: tokenJson.scope || "read:user,public_repo"
    });
    res.cookie("apkhub_session", result.sessionToken, {
      httpOnly: true,
      secure: true,
      sameSite: "none",
      partitioned: true,
      maxAge: 7 * 24 * 60 * 60 * 1e3
    });
    return renderResultPage(true, "GitHub connected successfully. Closing window...", result.sessionToken);
  } catch (error) {
    console.error("GitHub OAuth callback error:", error);
    return renderResultPage(false, "We couldn't connect your GitHub account. Please try again.");
  }
}

// src/server/routes/developerRoutes.ts
import crypto4 from "node:crypto";
import express3 from "express";
import { and as and2, desc as desc3, eq as eq6, inArray as inArray2, sql as sql2 } from "drizzle-orm";

// src/server/githubService.ts
import { desc as desc2, eq as eq5 } from "drizzle-orm";
var GitHubApiError = class extends Error {
  constructor(message, statusCode) {
    super(message);
    this.statusCode = statusCode;
  }
};
function buildGitHubHeaders(token) {
  const headers = {
    Accept: "application/vnd.github+json",
    "X-GitHub-Api-Version": "2022-11-28",
    "User-Agent": "APKHub-Platform/1.0"
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  return headers;
}
async function githubFetch(url, token) {
  const res = await fetch(url, { headers: buildGitHubHeaders(token) });
  if (res.status === 403 || res.status === 429) {
    const remaining = res.headers.get("x-ratelimit-remaining");
    if (remaining === "0" || res.status === 429) {
      throw new GitHubApiError(
        "GitHub temporarily limited API requests. Please try syncing again later.",
        429
      );
    }
  }
  if (res.status === 401 || res.status === 404) {
    throw new GitHubApiError(
      "This repository is no longer accessible from your GitHub account. Reconnect GitHub or select another repository.",
      res.status
    );
  }
  if (!res.ok) {
    throw new GitHubApiError(`GitHub API returned status ${res.status}.`, res.status);
  }
  return await res.json();
}
async function fetchUserGitHubRepos(token) {
  const raw = await githubFetch("https://api.github.com/user/repos?sort=updated&per_page=50&type=owner", token);
  return raw.map((r) => ({
    id: r.id,
    name: r.name,
    fullName: r.full_name,
    owner: r.owner.login,
    htmlUrl: r.html_url,
    description: r.description || "",
    defaultBranch: r.default_branch || "main",
    stargazersCount: r.stargazers_count || 0,
    isPrivate: r.private,
    updatedAt: r.updated_at
  }));
}
async function fetchGitHubRepo(owner, repo, token) {
  const r = await githubFetch(`https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`, token);
  return {
    id: r.id,
    name: r.name,
    fullName: r.full_name,
    owner: r.owner.login,
    htmlUrl: r.html_url,
    description: r.description || "",
    defaultBranch: r.default_branch || "main",
    stargazersCount: r.stargazers_count || 0,
    isPrivate: r.private,
    updatedAt: r.updated_at
  };
}
async function fetchGitHubReleases(owner, repo, token) {
  return githubFetch(
    `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/releases?per_page=25`,
    token
  );
}
async function syncAppReleasesFromGitHub(appId, options) {
  const [appRow] = await db.select().from(apps).where(eq5(apps.id, appId));
  if (!appRow) {
    throw new GitHubApiError("App not found.", 404);
  }
  const [repoRow] = await db.select().from(appRepositories).where(eq5(appRepositories.appId, appId));
  if (!repoRow) {
    throw new GitHubApiError("No GitHub repository linked to this app.", 400);
  }
  if (appRow.isDemo) {
    await db.update(appRepositories).set({ lastSyncedAt: /* @__PURE__ */ new Date(), syncStatus: "success", syncError: "", updatedAt: /* @__PURE__ */ new Date() }).where(eq5(appRepositories.id, repoRow.id));
    return {
      syncedReleases: 0,
      newReleases: 0,
      apkAssetsIndexed: 0,
      latestVersionName: appRow.latestVersionName,
      warnings: ["Demo listing uses sample metadata; connect a real GitHub repository to sync live releases."]
    };
  }
  await db.update(appRepositories).set({ syncStatus: "syncing", syncError: "", updatedAt: /* @__PURE__ */ new Date() }).where(eq5(appRepositories.id, repoRow.id));
  const warnings = [];
  let newReleases = 0;
  let apkAssetsIndexed = 0;
  try {
    const token = options?.accessToken || void 0;
    const repoMeta = await fetchGitHubRepo(repoRow.owner, repoRow.name, token);
    const ghReleases = await fetchGitHubReleases(repoRow.owner, repoRow.name, token);
    await db.update(appRepositories).set({
      stargazersCount: repoMeta.stargazersCount,
      description: repoMeta.description,
      defaultBranch: repoMeta.defaultBranch,
      updatedAt: /* @__PURE__ */ new Date()
    }).where(eq5(appRepositories.id, repoRow.id));
    const existingReleases = await db.select().from(releases).where(eq5(releases.appId, appId));
    const seenGithubReleaseIds = /* @__PURE__ */ new Set();
    const previousAssets = await db.select({ signingCert: apkAssets.signingCertificateSha256 }).from(apkAssets).innerJoin(releases, eq5(apkAssets.releaseId, releases.id)).where(eq5(releases.appId, appId)).orderBy(desc2(apkAssets.createdAt)).limit(1);
    const prevSigningCert = previousAssets[0]?.signingCert || "";
    for (const ghRel of ghReleases) {
      if (ghRel.draft) continue;
      seenGithubReleaseIds.add(ghRel.id);
      const supportedAssets = (ghRel.assets || []).filter(
        (a) => isSupportedApkAsset(a.name) && isTrustedGitHubDownloadUrl(a.browser_download_url)
      );
      if (supportedAssets.length === 0) {
        warnings.push(`Release ${ghRel.tag_name}: This release does not contain a supported APK asset.`);
      }
      const existingRel = existingReleases.find((r) => r.githubReleaseId === ghRel.id);
      let releaseRecordId;
      if (existingRel) {
        await db.update(releases).set({
          tagName: ghRel.tag_name,
          releaseName: ghRel.name || ghRel.tag_name,
          releaseNotes: ghRel.body || "",
          publishedAt: ghRel.published_at ? new Date(ghRel.published_at) : new Date(ghRel.created_at),
          githubReleaseUrl: ghRel.html_url,
          isPrerelease: ghRel.prerelease,
          isDraft: ghRel.draft,
          isDeletedUpstream: false,
          updatedAt: /* @__PURE__ */ new Date()
        }).where(eq5(releases.id, existingRel.id));
        releaseRecordId = existingRel.id;
      } else {
        const [insertedRel] = await db.insert(releases).values({
          appId,
          githubReleaseId: ghRel.id,
          tagName: ghRel.tag_name,
          releaseName: ghRel.name || ghRel.tag_name,
          releaseNotes: ghRel.body || "",
          publishedAt: ghRel.published_at ? new Date(ghRel.published_at) : new Date(ghRel.created_at),
          githubReleaseUrl: ghRel.html_url,
          isPrerelease: ghRel.prerelease,
          isDraft: ghRel.draft,
          isDeletedUpstream: false,
          isLatest: false
        }).returning();
        releaseRecordId = insertedRel.id;
        newReleases += 1;
      }
      const versionInfo = parseVersionInfo(ghRel.tag_name);
      for (const asset of supportedAssets) {
        const existingAsset = await db.select().from(apkAssets).where(eq5(apkAssets.githubAssetId, asset.id));
        let sha256 = existingAsset[0]?.apkFileSha256 || extractSha256FromGitHubDigest(asset.digest);
        if (!sha256) {
          sha256 = await computeRemoteApkSha256(asset.browser_download_url, asset.size, token);
        }
        const architecture = detectArchitecture(asset.name);
        const existingCert = existingAsset[0]?.signingCertificateSha256 || "";
        const signingIdentityChanged = Boolean(prevSigningCert && existingCert && prevSigningCert !== existingCert);
        if (existingAsset[0]) {
          await db.update(apkAssets).set({
            fileName: asset.name,
            downloadUrl: asset.browser_download_url,
            sizeBytes: asset.size,
            contentType: asset.content_type || "application/vnd.android.package-archive",
            apkFileSha256: existingAsset[0].apkFileSha256 || sha256,
            architecture,
            versionName: versionInfo.versionName,
            versionCode: versionInfo.versionCode,
            updatedAt: /* @__PURE__ */ new Date()
          }).where(eq5(apkAssets.id, existingAsset[0].id));
        } else {
          await db.insert(apkAssets).values({
            releaseId: releaseRecordId,
            githubAssetId: asset.id,
            fileName: asset.name,
            downloadUrl: asset.browser_download_url,
            sizeBytes: asset.size,
            contentType: asset.content_type || "application/vnd.android.package-archive",
            apkFileSha256: sha256,
            signingCertificateSha256: "",
            signingIdentityChanged,
            packageName: appRow.packageName,
            versionName: versionInfo.versionName,
            versionCode: versionInfo.versionCode,
            architecture
          });
        }
        apkAssetsIndexed += 1;
      }
    }
    for (const rel of existingReleases) {
      if (!seenGithubReleaseIds.has(rel.githubReleaseId) && !rel.isDeletedUpstream) {
        await db.update(releases).set({ isDeletedUpstream: true, isLatest: false, updatedAt: /* @__PURE__ */ new Date() }).where(eq5(releases.id, rel.id));
      }
    }
    const allUpdatedReleases = await db.select().from(releases).where(eq5(releases.appId, appId)).orderBy(desc2(releases.publishedAt), desc2(releases.id));
    let latestRelId = null;
    let latestVersionName = appRow.latestVersionName;
    let latestVersionCode = appRow.latestVersionCode;
    for (const rel of allUpdatedReleases) {
      if (!rel.isDeletedUpstream && !rel.isDraft && !rel.isPrerelease) {
        const assetsForRel = await db.select().from(apkAssets).where(eq5(apkAssets.releaseId, rel.id));
        if (assetsForRel.length > 0) {
          latestRelId = rel.id;
          const parsed = parseVersionInfo(rel.tagName);
          latestVersionName = parsed.versionName;
          latestVersionCode = parsed.versionCode;
          break;
        }
      }
    }
    for (const rel of allUpdatedReleases) {
      const shouldBeLatest = rel.id === latestRelId;
      if (rel.isLatest !== shouldBeLatest) {
        await db.update(releases).set({ isLatest: shouldBeLatest }).where(eq5(releases.id, rel.id));
      }
    }
    await db.update(apps).set({
      latestVersionName,
      latestVersionCode,
      updatedAt: /* @__PURE__ */ new Date()
    }).where(eq5(apps.id, appId));
    await db.update(appRepositories).set({
      lastSyncedAt: /* @__PURE__ */ new Date(),
      syncStatus: "success",
      syncError: "",
      updatedAt: /* @__PURE__ */ new Date()
    }).where(eq5(appRepositories.id, repoRow.id));
    await db.insert(appVerifications).values({
      appId,
      githubConnected: true,
      repositoryVerified: true
    }).onConflictDoUpdate({
      target: appVerifications.appId,
      set: {
        githubConnected: true,
        repositoryVerified: true,
        updatedAt: /* @__PURE__ */ new Date()
      }
    });
    if (newReleases > 0 && options?.notifyUserId) {
      await db.insert(notifications).values({
        userId: options.notifyUserId,
        title: `Synced ${newReleases} new release${newReleases > 1 ? "s" : ""} for ${appRow.name}`,
        message: `Latest version is now ${latestVersionName} with ${apkAssetsIndexed} APK asset(s) indexed.`,
        type: "release",
        linkUrl: `/dashboard/apps/${appId}/releases`
      });
    }
    return {
      syncedReleases: seenGithubReleaseIds.size,
      newReleases,
      apkAssetsIndexed,
      latestVersionName,
      warnings
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : "GitHub sync failed.";
    await db.update(appRepositories).set({
      syncStatus: "error",
      syncError: message,
      updatedAt: /* @__PURE__ */ new Date()
    }).where(eq5(appRepositories.id, repoRow.id));
    throw error;
  }
}

// src/server/routes/developerRoutes.ts
var { Router: Router3 } = express3;
var developerRoutes = Router3();
developerRoutes.use(requireAuth);
async function getDeveloperToken(userId) {
  const [gh] = await db.select().from(githubAccounts).where(eq6(githubAccounts.userId, userId));
  if (!gh || !gh.accessTokenEncrypted) return void 0;
  return decryptSecret(gh.accessTokenEncrypted) || void 0;
}
async function getOwnedApp(appId, developerId) {
  if (!developerId) return null;
  const [appRow] = await db.select().from(apps).where(and2(eq6(apps.id, appId), eq6(apps.developerId, developerId)));
  return appRow ?? null;
}
developerRoutes.get("/overview", async (req, res) => {
  try {
    const user = req.currentUser;
    if (!user.developerId) {
      return res.json({ apps: [], totalDownloads: 0, totalReleases: 0, notifications: [] });
    }
    const [devRow, devApps, ghRow, notifRows] = await Promise.all([
      db.select().from(developers).where(eq6(developers.id, user.developerId)),
      db.select().from(apps).where(eq6(apps.developerId, user.developerId)).orderBy(desc3(apps.updatedAt)),
      db.select().from(githubAccounts).where(eq6(githubAccounts.userId, user.id)),
      db.select().from(notifications).where(eq6(notifications.userId, user.id)).orderBy(desc3(notifications.createdAt)).limit(15)
    ]);
    const appIds = devApps.map((a) => a.id);
    const repoRows = appIds.length ? await db.select().from(appRepositories).where(inArray2(appRepositories.appId, appIds)) : [];
    const relCounts = appIds.length ? await db.select({ appId: releases.appId, count: sql2`count(*)::int` }).from(releases).where(inArray2(releases.appId, appIds)).groupBy(releases.appId) : [];
    const repoMap = new Map(repoRows.map((r) => [r.appId, r]));
    const relCountMap = new Map(relCounts.map((r) => [r.appId, r.count]));
    const totalDownloads = devApps.reduce((sum, a) => sum + a.downloadCount, 0);
    const totalReleases = relCounts.reduce((sum, r) => sum + r.count, 0);
    res.json({
      developer: devRow[0] ?? null,
      githubAccount: ghRow[0] ? {
        githubLogin: ghRow[0].githubLogin,
        avatarUrl: ghRow[0].avatarUrl,
        profileUrl: ghRow[0].profileUrl,
        scopes: ghRow[0].scopes,
        connectedAt: ghRow[0].connectedAt
      } : null,
      totalDownloads,
      totalReleases,
      apps: devApps.map((a) => ({
        ...a,
        repository: repoMap.get(a.id) ? {
          fullName: repoMap.get(a.id).fullName,
          htmlUrl: repoMap.get(a.id).htmlUrl,
          lastSyncedAt: repoMap.get(a.id).lastSyncedAt,
          syncStatus: repoMap.get(a.id).syncStatus,
          syncError: repoMap.get(a.id).syncError
        } : null,
        releaseCount: relCountMap.get(a.id) ?? 0
      })),
      notifications: notifRows
    });
  } catch (error) {
    console.error("GET /api/developer/overview error:", error);
    res.status(500).json({ error: "Failed to load developer dashboard." });
  }
});
developerRoutes.get("/github/repos", async (req, res) => {
  try {
    const token = await getDeveloperToken(req.currentUser.id);
    if (!token) {
      return res.status(400).json({
        error: "GitHub account is not connected yet. Connect GitHub or inspect a public repository by owner/name.",
        requiresGitHub: true
      });
    }
    const repos = await fetchUserGitHubRepos(token);
    res.json({ repos });
  } catch (error) {
    if (error instanceof GitHubApiError) {
      return res.status(error.statusCode).json({ error: error.message });
    }
    res.status(500).json({ error: "Failed to fetch GitHub repositories." });
  }
});
developerRoutes.get("/github/inspect", async (req, res) => {
  try {
    const fullName = typeof req.query.fullName === "string" ? req.query.fullName.trim() : "";
    const cleaned = fullName.replace(/^https?:\/\/github\.com\//i, "").replace(/\.git$/i, "").replace(/^\/+|\/+$/g, "");
    const parts = cleaned.split("/");
    if (parts.length !== 2 || !parts[0] || !parts[1]) {
      return res.status(400).json({ error: "Enter a repository as owner/repo or a GitHub repository URL." });
    }
    const token = await getDeveloperToken(req.currentUser.id);
    const [repoMeta, rawReleases] = await Promise.all([
      fetchGitHubRepo(parts[0], parts[1], token),
      fetchGitHubReleases(parts[0], parts[1], token)
    ]);
    const detectedReleases = rawReleases.filter((r) => !r.draft).map((r) => {
      const apkAssetsList = (r.assets || []).filter((a) => isSupportedApkAsset(a.name)).map((a) => ({
        githubAssetId: a.id,
        fileName: a.name,
        sizeBytes: a.size,
        downloadUrl: a.browser_download_url,
        architecture: detectArchitecture(a.name)
      }));
      const parsed = parseVersionInfo(r.tag_name);
      return {
        githubReleaseId: r.id,
        tagName: r.tag_name,
        releaseName: r.name || r.tag_name,
        releaseNotes: r.body || "",
        publishedAt: r.published_at || r.created_at,
        isPrerelease: r.prerelease,
        versionName: parsed.versionName,
        versionCode: parsed.versionCode,
        apkAssets: apkAssetsList
      };
    });
    res.json({
      repository: repoMeta,
      releases: detectedReleases
    });
  } catch (error) {
    if (error instanceof GitHubApiError) {
      return res.status(error.statusCode).json({ error: error.message });
    }
    res.status(500).json({ error: "Unable to inspect GitHub repository." });
  }
});
developerRoutes.post("/apps", async (req, res) => {
  try {
    const user = req.currentUser;
    if (!user.developerId) {
      return res.status(400).json({ error: "Developer profile missing." });
    }
    const repoFullName = typeof req.body?.repoFullName === "string" ? req.body.repoFullName.trim() : "";
    const name = typeof req.body?.name === "string" ? req.body.name.trim() : "";
    const shortDescription = typeof req.body?.shortDescription === "string" ? req.body.shortDescription.trim() : "";
    const fullDescription = typeof req.body?.fullDescription === "string" ? req.body.fullDescription.trim() : "";
    const packageName = typeof req.body?.packageName === "string" ? req.body.packageName.trim() : "";
    const categoryId = req.body?.categoryId ? Number(req.body.categoryId) : null;
    const websiteUrl = typeof req.body?.websiteUrl === "string" ? req.body.websiteUrl.trim() : "";
    const privacyPolicyUrl = typeof req.body?.privacyPolicyUrl === "string" ? req.body.privacyPolicyUrl.trim() : "";
    const supportUrl = typeof req.body?.supportUrl === "string" ? req.body.supportUrl.trim() : "";
    const iconUrl = typeof req.body?.iconUrl === "string" ? req.body.iconUrl.trim() : "";
    const publishImmediately = req.body?.publish !== false;
    const tagNames = Array.isArray(req.body?.tags) ? req.body.tags.filter((t) => typeof t === "string" && t.trim().length > 0).slice(0, 8) : [];
    const screenshotsInput = Array.isArray(req.body?.screenshots) ? req.body.screenshots.filter(
      (s) => Boolean(s && typeof s === "object" && typeof s.imageUrl === "string")
    ).slice(0, 6) : [];
    if (!repoFullName.includes("/")) {
      return res.status(400).json({ error: "Valid GitHub repository (owner/repo) is required." });
    }
    if (!name || name.length < 2 || name.length > 80) {
      return res.status(400).json({ error: "App name must be between 2 and 80 characters." });
    }
    if (!packageName || !/^[a-zA-Z][a-zA-Z0-9_]*(\.[a-zA-Z0-9_]+)+$/.test(packageName)) {
      return res.status(400).json({ error: "Provide a valid Android package name (e.g., com.example.myapp)." });
    }
    if (!shortDescription || shortDescription.length < 8) {
      return res.status(400).json({ error: "Short description must be at least 8 characters." });
    }
    const [owner, repoName] = repoFullName.split("/");
    const token = await getDeveloperToken(user.id);
    const repoMeta = await fetchGitHubRepo(owner, repoName, token);
    const existingRepo = await db.select().from(appRepositories).where(eq6(appRepositories.githubRepositoryId, repoMeta.id));
    if (existingRepo[0]) {
      return res.status(409).json({ error: "This GitHub repository is already linked to an app listing." });
    }
    const baseSlug = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "android-app";
    let slug = baseSlug;
    const existingSlug = await db.select().from(apps).where(eq6(apps.slug, slug));
    if (existingSlug[0]) {
      slug = `${baseSlug}-${Date.now().toString().slice(-4)}`;
    }
    const webhookSecret = crypto4.randomBytes(24).toString("hex");
    const [createdApp] = await db.insert(apps).values({
      developerId: user.developerId,
      categoryId: categoryId || null,
      slug,
      name,
      packageName,
      shortDescription,
      fullDescription: fullDescription || shortDescription,
      iconUrl,
      websiteUrl,
      privacyPolicyUrl,
      supportUrl,
      status: publishImmediately ? "published" : "draft",
      isDemo: false,
      publishedAt: publishImmediately ? /* @__PURE__ */ new Date() : null
    }).returning();
    await db.insert(appRepositories).values({
      appId: createdApp.id,
      githubRepositoryId: repoMeta.id,
      owner: repoMeta.owner,
      name: repoMeta.name,
      fullName: repoMeta.fullName,
      htmlUrl: repoMeta.htmlUrl,
      description: repoMeta.description,
      defaultBranch: repoMeta.defaultBranch,
      stargazersCount: repoMeta.stargazersCount,
      webhookSecretEncrypted: encryptSecret(webhookSecret),
      syncStatus: "idle"
    });
    await db.insert(appVerifications).values({
      appId: createdApp.id,
      githubConnected: Boolean(token),
      repositoryVerified: true,
      platformReviewed: false
    });
    for (const rawTag of tagNames) {
      const tName = rawTag.trim();
      const tSlug = tName.toLowerCase().replace(/[^a-z0-9]+/g, "-");
      if (!tSlug) continue;
      await db.insert(tags).values({ slug: tSlug, name: tName }).onConflictDoNothing();
      const [tagRow] = await db.select().from(tags).where(eq6(tags.slug, tSlug));
      if (tagRow) {
        await db.insert(appTags).values({ appId: createdApp.id, tagId: tagRow.id }).onConflictDoNothing();
      }
    }
    if (screenshotsInput.length > 0) {
      await db.insert(appScreenshots).values(
        screenshotsInput.map((s, idx) => ({
          appId: createdApp.id,
          imageUrl: s.imageUrl,
          caption: s.caption || "",
          sortOrder: idx + 1
        }))
      );
    }
    const syncResult = await syncAppReleasesFromGitHub(createdApp.id, {
      accessToken: token,
      notifyUserId: user.id
    });
    await db.insert(auditLogs).values({
      actorUserId: user.id,
      action: "app.created",
      targetType: "app",
      targetId: String(createdApp.id),
      metadataJson: { slug: createdApp.slug, repo: repoMeta.fullName }
    });
    res.status(201).json({
      app: createdApp,
      syncResult,
      webhookSecret
    });
  } catch (error) {
    if (error instanceof GitHubApiError) {
      return res.status(error.statusCode).json({ error: error.message });
    }
    console.error("POST /api/developer/apps error:", error);
    res.status(500).json({ error: "Failed to create app listing." });
  }
});
developerRoutes.get("/apps/:id", async (req, res) => {
  try {
    const appId = Number(req.params.id);
    const appRow = await getOwnedApp(appId, req.currentUser.developerId);
    if (!appRow) {
      return res.status(404).json({ error: "App not found or access denied." });
    }
    const [repoRows, relRows, verRows, screenshotRows, tagRows] = await Promise.all([
      db.select().from(appRepositories).where(eq6(appRepositories.appId, appId)),
      db.select().from(releases).where(eq6(releases.appId, appId)).orderBy(desc3(releases.publishedAt), desc3(releases.id)),
      db.select().from(appVerifications).where(eq6(appVerifications.appId, appId)),
      db.select().from(appScreenshots).where(eq6(appScreenshots.appId, appId)).orderBy(appScreenshots.sortOrder),
      db.select({ name: tags.name, slug: tags.slug }).from(appTags).innerJoin(tags, eq6(appTags.tagId, tags.id)).where(eq6(appTags.appId, appId))
    ]);
    const relIds = relRows.map((r) => r.id);
    const assetRows = relIds.length ? await db.select().from(apkAssets).where(inArray2(apkAssets.releaseId, relIds)) : [];
    const repo = repoRows[0];
    res.json({
      app: appRow,
      repository: repo ? {
        id: repo.id,
        fullName: repo.fullName,
        htmlUrl: repo.htmlUrl,
        defaultBranch: repo.defaultBranch,
        stargazersCount: repo.stargazersCount,
        lastSyncedAt: repo.lastSyncedAt,
        syncStatus: repo.syncStatus,
        syncError: repo.syncError,
        webhookSecretConfigured: Boolean(repo.webhookSecretEncrypted)
      } : null,
      verification: verRows[0] ?? null,
      screenshots: screenshotRows,
      tags: tagRows,
      releases: relRows.map((r) => ({
        ...r,
        assets: assetRows.filter((a) => a.releaseId === r.id)
      }))
    });
  } catch (error) {
    console.error("GET /api/developer/apps/:id error:", error);
    res.status(500).json({ error: "Failed to load app details." });
  }
});
developerRoutes.patch("/apps/:id", async (req, res) => {
  try {
    const appId = Number(req.params.id);
    const appRow = await getOwnedApp(appId, req.currentUser.developerId);
    if (!appRow) {
      return res.status(404).json({ error: "App not found or access denied." });
    }
    const updates = {
      updatedAt: /* @__PURE__ */ new Date()
    };
    if (typeof req.body?.name === "string" && req.body.name.trim().length >= 2) {
      updates.name = req.body.name.trim();
    }
    if (typeof req.body?.shortDescription === "string") {
      updates.shortDescription = req.body.shortDescription.trim();
    }
    if (typeof req.body?.fullDescription === "string") {
      updates.fullDescription = req.body.fullDescription.trim();
    }
    if (typeof req.body?.websiteUrl === "string") updates.websiteUrl = req.body.websiteUrl.trim();
    if (typeof req.body?.privacyPolicyUrl === "string") updates.privacyPolicyUrl = req.body.privacyPolicyUrl.trim();
    if (typeof req.body?.supportUrl === "string") updates.supportUrl = req.body.supportUrl.trim();
    if (typeof req.body?.iconUrl === "string") updates.iconUrl = req.body.iconUrl.trim();
    if (req.body?.categoryId !== void 0) {
      updates.categoryId = req.body.categoryId ? Number(req.body.categoryId) : null;
    }
    if (req.body?.status === "published" || req.body?.status === "unpublished" || req.body?.status === "draft") {
      if (appRow.status === "hidden" || appRow.status === "rejected") {
        return res.status(403).json({ error: "Cannot change status of an app moderated by an administrator." });
      }
      updates.status = req.body.status;
      if (req.body.status === "published" && !appRow.publishedAt) {
        updates.publishedAt = /* @__PURE__ */ new Date();
      }
    }
    const [updated] = await db.update(apps).set(updates).where(eq6(apps.id, appId)).returning();
    if (Array.isArray(req.body?.tags)) {
      await db.delete(appTags).where(eq6(appTags.appId, appId));
      for (const raw of req.body.tags.slice(0, 8)) {
        if (typeof raw !== "string" || !raw.trim()) continue;
        const tName = raw.trim();
        const tSlug = tName.toLowerCase().replace(/[^a-z0-9]+/g, "-");
        if (!tSlug) continue;
        await db.insert(tags).values({ slug: tSlug, name: tName }).onConflictDoNothing();
        const [tRow] = await db.select().from(tags).where(eq6(tags.slug, tSlug));
        if (tRow) await db.insert(appTags).values({ appId, tagId: tRow.id }).onConflictDoNothing();
      }
    }
    res.json({ app: updated });
  } catch (error) {
    console.error("PATCH /api/developer/apps/:id error:", error);
    res.status(500).json({ error: "Failed to update app." });
  }
});
developerRoutes.post("/apps/:id/sync", async (req, res) => {
  try {
    const appId = Number(req.params.id);
    const appRow = await getOwnedApp(appId, req.currentUser.developerId);
    if (!appRow) {
      return res.status(404).json({ error: "App not found or access denied." });
    }
    const token = await getDeveloperToken(req.currentUser.id);
    const result = await syncAppReleasesFromGitHub(appId, {
      accessToken: token,
      notifyUserId: req.currentUser.id
    });
    res.json({ syncResult: result });
  } catch (error) {
    if (error instanceof GitHubApiError) {
      return res.status(error.statusCode).json({ error: error.message });
    }
    console.error("POST /api/developer/apps/:id/sync error:", error);
    res.status(500).json({ error: "Failed to synchronize GitHub releases." });
  }
});
developerRoutes.post("/apps/:id/webhook-secret", async (req, res) => {
  try {
    const appId = Number(req.params.id);
    const appRow = await getOwnedApp(appId, req.currentUser.developerId);
    if (!appRow) {
      return res.status(404).json({ error: "App not found or access denied." });
    }
    const newSecret = crypto4.randomBytes(24).toString("hex");
    await db.update(appRepositories).set({ webhookSecretEncrypted: encryptSecret(newSecret), updatedAt: /* @__PURE__ */ new Date() }).where(eq6(appRepositories.appId, appId));
    res.json({ webhookSecret: newSecret });
  } catch (error) {
    console.error("Rotate webhook secret error:", error);
    res.status(500).json({ error: "Failed to rotate webhook secret." });
  }
});
developerRoutes.get("/analytics", async (req, res) => {
  try {
    const devId = req.currentUser.developerId;
    if (!devId) return res.json({ byApp: [], recentEvents: [] });
    const devApps = await db.select().from(apps).where(eq6(apps.developerId, devId));
    const appIds = devApps.map((a) => a.id);
    if (appIds.length === 0) return res.json({ byApp: [], recentEvents: [] });
    const recentEvents = await db.select({
      id: downloads.id,
      appId: downloads.appId,
      releaseId: downloads.releaseId,
      assetId: downloads.assetId,
      userAgentFamily: downloads.userAgentFamily,
      createdAt: downloads.createdAt
    }).from(downloads).where(inArray2(downloads.appId, appIds)).orderBy(desc3(downloads.createdAt)).limit(50);
    res.json({
      byApp: devApps.map((a) => ({
        appId: a.id,
        name: a.name,
        slug: a.slug,
        downloadCount: a.downloadCount,
        latestVersionName: a.latestVersionName
      })),
      recentEvents
    });
  } catch (error) {
    console.error("GET /api/developer/analytics error:", error);
    res.status(500).json({ error: "Failed to load analytics." });
  }
});
developerRoutes.patch("/profile", async (req, res) => {
  try {
    const devId = req.currentUser.developerId;
    if (!devId) return res.status(404).json({ error: "Developer profile not found." });
    const updates = { updatedAt: /* @__PURE__ */ new Date() };
    if (typeof req.body?.displayName === "string" && req.body.displayName.trim()) {
      updates.displayName = req.body.displayName.trim().slice(0, 80);
    }
    if (typeof req.body?.bio === "string") {
      updates.bio = req.body.bio.trim().slice(0, 500);
    }
    if (typeof req.body?.websiteUrl === "string") {
      updates.websiteUrl = req.body.websiteUrl.trim().slice(0, 255);
    }
    if (typeof req.body?.supportEmail === "string") {
      updates.supportEmail = req.body.supportEmail.trim().slice(0, 120);
    }
    const [updated] = await db.update(developers).set(updates).where(eq6(developers.id, devId)).returning();
    res.json({ developer: updated });
  } catch (error) {
    console.error("PATCH /api/developer/profile error:", error);
    res.status(500).json({ error: "Failed to update developer profile." });
  }
});
developerRoutes.post("/notifications/read", async (req, res) => {
  try {
    await db.update(notifications).set({ isRead: true }).where(eq6(notifications.userId, req.currentUser.id));
    res.json({ ok: true });
  } catch (error) {
    res.status(500).json({ error: "Failed to mark notifications read." });
  }
});
developerRoutes.get("/categories", async (_req, res) => {
  const rows = await db.select().from(categories).orderBy(categories.sortOrder);
  res.json({ categories: rows });
});

// src/server/routes/webhookRoutes.ts
import express4 from "express";
import { eq as eq7 } from "drizzle-orm";
var { Router: Router4 } = express4;
var webhookRoutes = Router4();
var SUPPORTED_RELEASE_ACTIONS = /* @__PURE__ */ new Set([
  "published",
  "edited",
  "deleted",
  "prereleased",
  "released"
]);
webhookRoutes.post("/github", async (req, res) => {
  try {
    const rawBody = Buffer.isBuffer(req.body) ? req.body : Buffer.from(JSON.stringify(req.body || {}));
    const eventType = String(req.headers["x-github-event"] || "");
    const signature = typeof req.headers["x-hub-signature-256"] === "string" ? req.headers["x-hub-signature-256"] : void 0;
    if (!eventType || !signature) {
      return res.status(401).json({ error: "Missing GitHub event or signature header." });
    }
    let payload;
    try {
      payload = JSON.parse(rawBody.toString("utf8"));
    } catch {
      return res.status(400).json({ error: "Invalid JSON webhook payload." });
    }
    const repoGithubId = payload.repository?.id;
    if (!repoGithubId) {
      return res.status(400).json({ error: "Missing repository identifier in payload." });
    }
    const [repoRow] = await db.select().from(appRepositories).where(eq7(appRepositories.githubRepositoryId, repoGithubId));
    if (!repoRow) {
      return res.status(404).json({ error: "Repository not registered on APKHub." });
    }
    const repoSecret = repoRow.webhookSecretEncrypted ? decryptSecret(repoRow.webhookSecretEncrypted) : "";
    const platformSecret = process.env.GITHUB_WEBHOOK_SECRET?.trim() || "";
    const validRepoSig = repoSecret ? verifyGitHubWebhookSignature(rawBody, signature, repoSecret) : false;
    const validPlatformSig = platformSecret ? verifyGitHubWebhookSignature(rawBody, signature, platformSecret) : false;
    if (!validRepoSig && !validPlatformSig) {
      return res.status(401).json({ error: "Invalid GitHub webhook signature." });
    }
    if (eventType === "ping") {
      return res.json({ ok: true, event: "ping" });
    }
    if (eventType !== "release" || !payload.action || !SUPPORTED_RELEASE_ACTIONS.has(payload.action)) {
      return res.json({ ok: true, ignored: true, event: eventType, action: payload.action || null });
    }
    const [appRow] = await db.select().from(apps).where(eq7(apps.id, repoRow.appId));
    if (!appRow) {
      return res.status(404).json({ error: "Linked app not found." });
    }
    if (payload.action === "deleted" && payload.release?.id) {
      await db.update(releases).set({ isDeletedUpstream: true, isLatest: false, updatedAt: /* @__PURE__ */ new Date() }).where(eq7(releases.githubReleaseId, payload.release.id));
    }
    const [ghRow] = await db.select().from(githubAccounts).where(eq7(githubAccounts.githubUserId, repoGithubId));
    const accessToken = ghRow?.accessTokenEncrypted ? decryptSecret(ghRow.accessTokenEncrypted) : void 0;
    const syncResult = await syncAppReleasesFromGitHub(appRow.id, { accessToken });
    await db.insert(auditLogs).values({
      action: `webhook.release.${payload.action}`,
      targetType: "app",
      targetId: String(appRow.id),
      metadataJson: {
        repository: repoRow.fullName,
        tagName: payload.release?.tag_name || "",
        newReleases: syncResult.newReleases
      }
    });
    return res.json({ ok: true, syncResult });
  } catch (error) {
    console.error("GitHub webhook error:", error);
    return res.status(500).json({ error: "Webhook processing failed." });
  }
});

// src/server/routes/adminRoutes.ts
import express5 from "express";
import { desc as desc4, eq as eq8, ilike as ilike2, inArray as inArray3, or as or2, sql as sql3 } from "drizzle-orm";
var { Router: Router5 } = express5;
var adminRoutes = Router5();
adminRoutes.use(requireAuth, requireAdmin);
async function logAdminAction(req, action, targetType, targetId, metadataJson = {}) {
  const ip = (typeof req.headers["x-forwarded-for"] === "string" ? req.headers["x-forwarded-for"].split(",")[0]?.trim() : void 0) || req.ip || "unknown";
  await db.insert(auditLogs).values({
    actorUserId: req.currentUser.id,
    action,
    targetType,
    targetId,
    metadataJson,
    ipHash: hashIpAddress(ip)
  });
}
adminRoutes.get("/overview", async (_req, res) => {
  try {
    const [
      [appCountRow],
      [devCountRow],
      [downloadSumRow],
      [pendingReviewRow],
      [openReportsRow],
      recentReleases
    ] = await Promise.all([
      db.select({ count: sql3`count(*)::int` }).from(apps),
      db.select({ count: sql3`count(*)::int` }).from(developers).where(eq8(developers.isSuspended, false)),
      db.select({ total: sql3`coalesce(sum(${apps.downloadCount}), 0)::int` }).from(apps),
      db.select({ count: sql3`count(*)::int` }).from(appVerifications).where(eq8(appVerifications.platformReviewed, false)),
      db.select({ count: sql3`count(*)::int` }).from(reports).where(eq8(reports.status, "open")),
      db.select({
        id: releases.id,
        tagName: releases.tagName,
        releaseName: releases.releaseName,
        publishedAt: releases.publishedAt,
        appId: apps.id,
        appName: apps.name,
        appSlug: apps.slug
      }).from(releases).innerJoin(apps, eq8(releases.appId, apps.id)).orderBy(desc4(releases.createdAt)).limit(8)
    ]);
    res.json({
      metrics: {
        totalApps: appCountRow?.count ?? 0,
        activeDevelopers: devCountRow?.count ?? 0,
        totalDownloads: downloadSumRow?.total ?? 0,
        pendingReviews: pendingReviewRow?.count ?? 0,
        openReports: openReportsRow?.count ?? 0
      },
      recentReleases
    });
  } catch (error) {
    console.error("GET /api/admin/overview error:", error);
    res.status(500).json({ error: "Failed to load admin overview." });
  }
});
adminRoutes.get("/apps", async (req, res) => {
  try {
    const q = typeof req.query.q === "string" ? req.query.q.trim() : "";
    const status = typeof req.query.status === "string" ? req.query.status.trim() : "";
    const rows = await db.select().from(apps).where(
      q ? or2(ilike2(apps.name, `%${q}%`), ilike2(apps.packageName, `%${q}%`), ilike2(apps.slug, `%${q}%`)) : status ? eq8(apps.status, status) : void 0
    ).orderBy(desc4(apps.updatedAt)).limit(100);
    const appIds = rows.map((a) => a.id);
    const devIds = [...new Set(rows.map((a) => a.developerId))];
    const [devRows, verRows, featRows, repoRows] = await Promise.all([
      devIds.length ? db.select().from(developers).where(inArray3(developers.id, devIds)) : Promise.resolve([]),
      appIds.length ? db.select().from(appVerifications).where(inArray3(appVerifications.appId, appIds)) : Promise.resolve([]),
      appIds.length ? db.select().from(featuredApps).where(inArray3(featuredApps.appId, appIds)) : Promise.resolve([]),
      appIds.length ? db.select().from(appRepositories).where(inArray3(appRepositories.appId, appIds)) : Promise.resolve([])
    ]);
    const devMap = new Map(devRows.map((d) => [d.id, d]));
    const verMap = new Map(verRows.map((v) => [v.appId, v]));
    const featMap = new Map(featRows.map((f) => [f.appId, f]));
    const repoMap = new Map(repoRows.map((r) => [r.appId, r]));
    res.json({
      apps: rows.map((a) => ({
        ...a,
        developer: devMap.get(a.developerId) ?? null,
        verification: verMap.get(a.id) ?? null,
        featured: featMap.get(a.id) ?? null,
        repository: repoMap.get(a.id) ? { fullName: repoMap.get(a.id).fullName, htmlUrl: repoMap.get(a.id).htmlUrl } : null
      }))
    });
  } catch (error) {
    console.error("GET /api/admin/apps error:", error);
    res.status(500).json({ error: "Failed to load apps for moderation." });
  }
});
adminRoutes.get("/apps/:id", async (req, res) => {
  try {
    const appId = Number(req.params.id);
    const [appRow] = await db.select().from(apps).where(eq8(apps.id, appId));
    if (!appRow) return res.status(404).json({ error: "App not found." });
    const [devRows, verRows, relRows] = await Promise.all([
      db.select().from(developers).where(eq8(developers.id, appRow.developerId)),
      db.select().from(appVerifications).where(eq8(appVerifications.appId, appId)),
      db.select().from(releases).where(eq8(releases.appId, appId)).orderBy(desc4(releases.publishedAt))
    ]);
    const relIds = relRows.map((r) => r.id);
    const assetRows = relIds.length ? await db.select().from(apkAssets).where(inArray3(apkAssets.releaseId, relIds)) : [];
    res.json({
      app: appRow,
      developer: devRows[0] ?? null,
      verification: verRows[0] ?? null,
      releases: relRows.map((r) => ({ ...r, assets: assetRows.filter((a) => a.releaseId === r.id) }))
    });
  } catch (error) {
    res.status(500).json({ error: "Failed to load app inspection data." });
  }
});
adminRoutes.patch("/apps/:id/moderate", async (req, res) => {
  try {
    const appId = Number(req.params.id);
    const [appRow] = await db.select().from(apps).where(eq8(apps.id, appId));
    if (!appRow) return res.status(404).json({ error: "App not found." });
    const allowedStatuses = /* @__PURE__ */ new Set(["published", "unpublished", "hidden", "rejected", "pending_review"]);
    if (typeof req.body?.status === "string" && allowedStatuses.has(req.body.status)) {
      await db.update(apps).set({ status: req.body.status, updatedAt: /* @__PURE__ */ new Date() }).where(eq8(apps.id, appId));
      await logAdminAction(req, `app.status.${req.body.status}`, "app", String(appId), {
        slug: appRow.slug
      });
    }
    if (typeof req.body?.platformReviewed === "boolean") {
      await db.insert(appVerifications).values({
        appId,
        platformReviewed: req.body.platformReviewed,
        reviewedBy: req.currentUser.id,
        reviewNotes: typeof req.body.reviewNotes === "string" ? req.body.reviewNotes : "",
        reviewedAt: /* @__PURE__ */ new Date()
      }).onConflictDoUpdate({
        target: appVerifications.appId,
        set: {
          platformReviewed: req.body.platformReviewed,
          reviewedBy: req.currentUser.id,
          reviewNotes: typeof req.body.reviewNotes === "string" ? req.body.reviewNotes : "",
          reviewedAt: /* @__PURE__ */ new Date(),
          updatedAt: /* @__PURE__ */ new Date()
        }
      });
      await logAdminAction(req, "app.verification.updated", "app", String(appId), {
        platformReviewed: req.body.platformReviewed
      });
    }
    if (typeof req.body?.featured === "boolean") {
      if (req.body.featured) {
        await db.insert(featuredApps).values({
          appId,
          position: Number(req.body.position) || 1,
          label: typeof req.body.featureLabel === "string" && req.body.featureLabel.trim() ? req.body.featureLabel.trim() : "Featured",
          featuredBy: req.currentUser.id
        }).onConflictDoUpdate({
          target: featuredApps.appId,
          set: {
            position: Number(req.body.position) || 1,
            label: typeof req.body.featureLabel === "string" && req.body.featureLabel.trim() ? req.body.featureLabel.trim() : "Featured"
          }
        });
        await logAdminAction(req, "app.featured", "app", String(appId));
      } else {
        await db.delete(featuredApps).where(eq8(featuredApps.appId, appId));
        await logAdminAction(req, "app.unfeatured", "app", String(appId));
      }
    }
    const [updated] = await db.select().from(apps).where(eq8(apps.id, appId));
    res.json({ app: updated });
  } catch (error) {
    console.error("PATCH /api/admin/apps/:id/moderate error:", error);
    res.status(500).json({ error: "Moderation update failed." });
  }
});
adminRoutes.delete("/apps/:id", async (req, res) => {
  try {
    const appId = Number(req.params.id);
    const [appRow] = await db.select().from(apps).where(eq8(apps.id, appId));
    if (!appRow) return res.status(404).json({ error: "App not found." });
    await db.delete(apps).where(eq8(apps.id, appId));
    await logAdminAction(req, "app.deleted", "app", String(appId), { name: appRow.name, slug: appRow.slug });
    res.json({ ok: true });
  } catch (error) {
    res.status(500).json({ error: "Failed to delete app listing." });
  }
});
adminRoutes.get("/developers", async (_req, res) => {
  try {
    const devRows = await db.select().from(developers).orderBy(desc4(developers.createdAt));
    const userIds = devRows.map((d) => d.userId);
    const userRows = userIds.length ? await db.select().from(users).where(inArray3(users.id, userIds)) : [];
    const userMap = new Map(userRows.map((u) => [u.id, u]));
    res.json({
      developers: devRows.map((d) => ({
        ...d,
        userEmail: userMap.get(d.userId)?.email ?? "",
        role: userMap.get(d.userId)?.role ?? "developer"
      }))
    });
  } catch (error) {
    res.status(500).json({ error: "Failed to load developers." });
  }
});
adminRoutes.patch("/developers/:id", async (req, res) => {
  try {
    const devId = Number(req.params.id);
    const [dev] = await db.select().from(developers).where(eq8(developers.id, devId));
    if (!dev) return res.status(404).json({ error: "Developer not found." });
    const updates = { updatedAt: /* @__PURE__ */ new Date() };
    if (typeof req.body?.isVerified === "boolean") updates.isVerified = req.body.isVerified;
    if (typeof req.body?.isFeatured === "boolean") updates.isFeatured = req.body.isFeatured;
    if (typeof req.body?.isSuspended === "boolean") {
      updates.isSuspended = req.body.isSuspended;
      await db.update(users).set({ isSuspended: req.body.isSuspended }).where(eq8(users.id, dev.userId));
    }
    const [updated] = await db.update(developers).set(updates).where(eq8(developers.id, devId)).returning();
    if (typeof req.body?.isVerified === "boolean") {
      await db.insert(developerVerifications).values({
        developerId: devId,
        identityVerified: req.body.isVerified,
        verifiedBy: req.currentUser.id,
        verifiedAt: /* @__PURE__ */ new Date()
      }).onConflictDoUpdate({
        target: developerVerifications.developerId,
        set: {
          identityVerified: req.body.isVerified,
          verifiedBy: req.currentUser.id,
          verifiedAt: /* @__PURE__ */ new Date(),
          updatedAt: /* @__PURE__ */ new Date()
        }
      });
    }
    await logAdminAction(req, "developer.updated", "developer", String(devId), updates);
    res.json({ developer: updated });
  } catch (error) {
    res.status(500).json({ error: "Failed to update developer." });
  }
});
adminRoutes.get("/reports", async (_req, res) => {
  try {
    const reportRows = await db.select().from(reports).orderBy(desc4(reports.createdAt)).limit(100);
    const appIds = [...new Set(reportRows.map((r) => r.appId))];
    const appRows = appIds.length ? await db.select().from(apps).where(inArray3(apps.id, appIds)) : [];
    const devIds = [...new Set(appRows.map((a) => a.developerId))];
    const devRows = devIds.length ? await db.select().from(developers).where(inArray3(developers.id, devIds)) : [];
    const appMap = new Map(appRows.map((a) => [a.id, a]));
    const devMap = new Map(devRows.map((d) => [d.id, d]));
    res.json({
      reports: reportRows.map((r) => {
        const app2 = appMap.get(r.appId);
        const dev = app2 ? devMap.get(app2.developerId) : void 0;
        return {
          id: r.id,
          reason: r.reason,
          details: r.details,
          status: r.status,
          adminNotes: r.adminNotes,
          createdAt: r.createdAt,
          updatedAt: r.updatedAt,
          app: app2 ? { id: app2.id, name: app2.name, slug: app2.slug, status: app2.status } : null,
          developer: dev ? { id: dev.id, username: dev.username, displayName: dev.displayName } : null
        };
      })
    });
  } catch (error) {
    res.status(500).json({ error: "Failed to load reports." });
  }
});
adminRoutes.patch("/reports/:id", async (req, res) => {
  try {
    const reportId = Number(req.params.id);
    const status = typeof req.body?.status === "string" ? req.body.status : void 0;
    const adminNotes = typeof req.body?.adminNotes === "string" ? req.body.adminNotes : void 0;
    const updates = {
      updatedAt: /* @__PURE__ */ new Date(),
      resolvedBy: req.currentUser.id
    };
    if (status && ["open", "investigating", "resolved", "dismissed"].includes(status)) {
      updates.status = status;
    }
    if (adminNotes !== void 0) {
      updates.adminNotes = adminNotes;
    }
    const [updated] = await db.update(reports).set(updates).where(eq8(reports.id, reportId)).returning();
    if (!updated) return res.status(404).json({ error: "Report not found." });
    await logAdminAction(req, "report.updated", "report", String(reportId), { status: updated.status });
    res.json({ report: updated });
  } catch (error) {
    res.status(500).json({ error: "Failed to update report." });
  }
});
adminRoutes.post("/categories", async (req, res) => {
  try {
    const name = typeof req.body?.name === "string" ? req.body.name.trim() : "";
    const description = typeof req.body?.description === "string" ? req.body.description.trim() : "";
    if (!name) return res.status(400).json({ error: "Category name is required." });
    const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
    const [created] = await db.insert(categories).values({ slug, name, description, sortOrder: Number(req.body?.sortOrder) || 10 }).returning();
    await logAdminAction(req, "category.created", "category", String(created.id), { name });
    res.status(201).json({ category: created });
  } catch (error) {
    res.status(500).json({ error: "Failed to create category." });
  }
});
adminRoutes.delete("/categories/:id", async (req, res) => {
  try {
    const id = Number(req.params.id);
    await db.delete(categories).where(eq8(categories.id, id));
    await logAdminAction(req, "category.deleted", "category", String(id));
    res.json({ ok: true });
  } catch (error) {
    res.status(500).json({ error: "Failed to delete category." });
  }
});
adminRoutes.get("/audit-logs", async (_req, res) => {
  try {
    const rows = await db.select().from(auditLogs).orderBy(desc4(auditLogs.createdAt)).limit(100);
    res.json({ logs: rows });
  } catch (error) {
    res.status(500).json({ error: "Failed to load audit logs." });
  }
});
adminRoutes.get("/settings", async (_req, res) => {
  try {
    const [row] = await db.select().from(platformSettings).where(eq8(platformSettings.key, "general"));
    res.json({ settings: row?.valueJson ?? {} });
  } catch (error) {
    res.status(500).json({ error: "Failed to load platform settings." });
  }
});
adminRoutes.patch("/settings", async (req, res) => {
  try {
    const valueJson = typeof req.body?.settings === "object" && req.body.settings ? req.body.settings : {};
    const [updated] = await db.insert(platformSettings).values({ key: "general", valueJson, updatedAt: /* @__PURE__ */ new Date() }).onConflictDoUpdate({
      target: platformSettings.key,
      set: { valueJson, updatedAt: /* @__PURE__ */ new Date() }
    }).returning();
    await logAdminAction(req, "settings.updated", "platform_settings", "general", valueJson);
    res.json({ settings: updated.valueJson });
  } catch (error) {
    res.status(500).json({ error: "Failed to update settings." });
  }
});

// src/server/app.ts
function getAppBaseUrl2() {
  const envUrl = process.env.APP_URL?.trim();
  if (envUrl && envUrl !== "MY_APP_URL") {
    return envUrl.replace(/\/+$/, "");
  }
  const vercelProd = process.env.VERCEL_PROJECT_PRODUCTION_URL?.trim();
  if (vercelProd) {
    return `https://${vercelProd.replace(/^https?:\/\//, "").replace(/\/+$/, "")}`;
  }
  const vercelUrl = process.env.VERCEL_URL?.trim();
  if (vercelUrl) {
    return `https://${vercelUrl.replace(/^https?:\/\//, "").replace(/\/+$/, "")}`;
  }
  return "http://localhost:3000";
}
function createApp() {
  const app2 = express6();
  app2.set("trust proxy", 1);
  app2.use("/api/webhooks", express6.raw({ type: "application/json", limit: "2mb" }), webhookRoutes);
  app2.use(express6.json({ limit: "2mb" }));
  app2.use(cookieParser());
  app2.use(
    "/api",
    createRateLimiter({
      windowMs: 60 * 1e3,
      maxRequests: 180,
      keyPrefix: "api-global"
    })
  );
  app2.get("/api/health", (_req, res) => {
    res.json({
      status: "ok",
      service: "apkhub",
      dbConfigured: Boolean(process.env.SQL_HOST)
    });
  });
  app2.get(["/auth/github/callback", "/auth/github/callback/"], handleGitHubOAuthCallback);
  app2.use("/api/auth", authRoutes);
  app2.use("/api/developer", developerRoutes);
  app2.use("/api/admin", adminRoutes);
  app2.use("/api", publicRoutes);
  app2.get("/robots.txt", (_req, res) => {
    const baseUrl = getAppBaseUrl2();
    res.type("text/plain").send(
      `User-agent: *
Allow: /
Disallow: /dashboard
Disallow: /admin
Disallow: /api/
Sitemap: ${baseUrl}/sitemap.xml
`
    );
  });
  app2.get("/sitemap.xml", async (_req, res) => {
    const baseUrl = getAppBaseUrl2();
    try {
      const [publishedApps, activeDevs] = await Promise.all([
        db.select({ slug: apps.slug, updatedAt: apps.updatedAt }).from(apps).where(eq9(apps.status, "published")),
        db.select({ username: developers.username, updatedAt: developers.updatedAt }).from(developers)
      ]);
      const urls = [
        `<url><loc>${baseUrl}/</loc></url>`,
        `<url><loc>${baseUrl}/explore</loc></url>`,
        `<url><loc>${baseUrl}/install-guide</loc></url>`,
        ...publishedApps.map(
          (a) => `<url><loc>${baseUrl}/apps/${encodeURIComponent(a.slug)}</loc><lastmod>${a.updatedAt.toISOString()}</lastmod></url>`
        ),
        ...activeDevs.map(
          (d) => `<url><loc>${baseUrl}/developers/${encodeURIComponent(d.username)}</loc><lastmod>${d.updatedAt.toISOString()}</lastmod></url>`
        )
      ];
      res.type("application/xml").send(
        `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.join("\n")}
</urlset>`
      );
    } catch {
      res.type("application/xml").send(`<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><url><loc>${baseUrl}/</loc></url></urlset>`);
    }
  });
  app2.use((err, _req, res, _next) => {
    console.error("Unhandled Express error:", err);
    if (res.headersSent) return;
    res.status(500).json({ error: "Internal server error." });
  });
  return app2;
}

// src/server/vercelEntry.ts
var app = createApp();
var vercelEntry_default = app;
export {
  vercelEntry_default as default
};
