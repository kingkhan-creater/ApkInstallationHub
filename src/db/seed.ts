import { count, eq } from 'drizzle-orm';
import { db } from './index.ts';
import {
  apkAssets,
  appRepositories,
  apps,
  appScreenshots,
  appTags,
  appVerifications,
  categories,
  developers,
  developerVerifications,
  featuredApps,
  platformSettings,
  releases,
  tags,
  users,
} from './schema.ts';

let bootstrapPromise: Promise<void> | null = null;

const DEFAULT_CATEGORIES = [
  { slug: 'developer-tools', name: 'Developer Tools', description: 'Debuggers, git clients, terminals, and utilities for engineers.', iconName: 'terminal', sortOrder: 1 },
  { slug: 'productivity', name: 'Productivity', description: 'Note-taking, task managers, timers, and offline workspaces.', iconName: 'layers', sortOrder: 2 },
  { slug: 'privacy-security', name: 'Privacy & Security', description: 'Password vaults, local firewalls, and encrypted tools.', iconName: 'shield', sortOrder: 3 },
  { slug: 'media-audio', name: 'Media & Audio', description: 'Open-source players, podcast apps, and audio recorders.', iconName: 'music', sortOrder: 4 },
  { slug: 'system-utilities', name: 'System Utilities', description: 'Battery monitors, file managers, and launcher tools.', iconName: 'cpu', sortOrder: 5 },
  { slug: 'education', name: 'Education', description: 'Flashcards, language tools, and STEM reference apps.', iconName: 'book', sortOrder: 6 },
];

export async function ensureSeeded(): Promise<void> {
  if (bootstrapPromise) return bootstrapPromise;

  bootstrapPromise = (async () => {
    try {
      const existingCats = await db.select({ value: count() }).from(categories);
      if ((existingCats[0]?.value ?? 0) === 0) {
        await db.insert(categories).values(DEFAULT_CATEGORIES).onConflictDoNothing();
      }

      const existingSettings = await db.select({ value: count() }).from(platformSettings);
      if ((existingSettings[0]?.value ?? 0) === 0) {
        await db
          .insert(platformSettings)
          .values([
            {
              key: 'general',
              valueJson: {
                platformName: 'APKHub',
                allowPublicDemoApps: true,
                requireAdminReviewBeforePublish: false,
                rateLimitRequestsPerMinute: 120,
              },
            },
          ])
          .onConflictDoNothing();
      }

      // Development demo showcase apps clearly flagged isDemo = true (PRD Section 39)
      const existingApps = await db.select({ value: count() }).from(apps);
      if ((existingApps[0]?.value ?? 0) === 0 && process.env.NODE_ENV !== 'production') {
        await seedDemoCatalog();
      }
    } catch (error) {
      // Allow retry on transient startup failure
      bootstrapPromise = null;
      console.error('Seed check error:', error);
    }
  })();

  return bootstrapPromise;
}

async function seedDemoCatalog() {
  const allCats = await db.select().from(categories);
  const catMap = new Map(allCats.map((c) => [c.slug, c.id]));

  const [demoUser] = await db
    .insert(users)
    .values({
      uid: 'demo-dev-001',
      email: 'indie-lab@example.org',
      name: 'Kiran Patel',
      role: 'developer',
    })
    .onConflictDoUpdate({
      target: users.uid,
      set: { name: 'Kiran Patel' },
    })
    .returning();

  const [demoDev] = await db
    .insert(developers)
    .values({
      userId: demoUser.id,
      username: 'kiran-indie-lab',
      displayName: 'Kiran Indie Lab',
      bio: 'Independent Android developer building offline-first productivity and system utilities released openly via GitHub Releases.',
      websiteUrl: 'https://github.com/kiran-indie-lab',
      isVerified: true,
      isFeatured: true,
    })
    .onConflictDoNothing()
    .returning();

  const dev =
    demoDev ??
    (await db.select().from(developers).where(eq(developers.username, 'kiran-indie-lab')))[0];
  if (!dev) return;

  await db
    .insert(developerVerifications)
    .values({
      developerId: dev.id,
      githubConnected: true,
      identityVerified: true,
      notes: 'Demo showcase developer',
      verifiedAt: new Date(),
    })
    .onConflictDoNothing();

  const demoTagNames = ['Open Source', 'Material 3', 'Offline First', 'Zero Trackers', 'Kotlin'];
  const tagIds: Record<string, number> = {};
  for (const name of demoTagNames) {
    const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '-');
    await db.insert(tags).values({ slug, name }).onConflictDoNothing();
    const [row] = await db.select().from(tags).where(eq(tags.slug, slug));
    if (row) tagIds[slug] = row.id;
  }

  const demoAppsData = [
    {
      slug: 'pocketgit-client',
      name: 'PocketGit Inspector',
      packageName: 'dev.apkhub.demo.pocketgit',
      categorySlug: 'developer-tools',
      shortDescription: 'Inspect commits, diffs, and GitHub Release artifacts directly from Android.',
      fullDescription:
        'PocketGit Inspector is a lightweight Kotlin + Jetpack Compose companion for reviewing pull requests, inspecting release checksums, and browsing local git repositories offline.\n\nAll binaries are published transparently through GitHub Releases with verifiable SHA-256 checksums.',
      latestVersionName: '1.4.2',
      latestVersionCode: 142,
      downloadCount: 1840,
      repoId: 9900001,
      repoName: 'pocketgit-inspector',
      releaseTags: ['1.4.2', '1.4.1', '1.4.0'],
      tagSlugs: ['open-source', 'kotlin', 'material-3'],
    },
    {
      slug: 'fieldnotes-offline',
      name: 'FieldNotes Vault',
      packageName: 'dev.apkhub.demo.fieldnotes',
      categorySlug: 'productivity',
      shortDescription: 'Markdown notebook with local encrypted backups and zero cloud lock-in.',
      fullDescription:
        'FieldNotes Vault keeps your technical notes, checklists, and snippets in plain Markdown files stored locally on your device.\n\nExport encrypted archives anytime or sync with your own folder provider.',
      latestVersionName: '2.1.0',
      latestVersionCode: 210,
      downloadCount: 1295,
      repoId: 9900002,
      repoName: 'fieldnotes-vault',
      releaseTags: ['2.1.0', '2.0.4'],
      tagSlugs: ['offline-first', 'zero-trackers', 'material-3'],
    },
    {
      slug: 'netguard-monitor',
      name: 'PacketPulse Meter',
      packageName: 'dev.apkhub.demo.packetpulse',
      categorySlug: 'system-utilities',
      shortDescription: 'Real-time per-app bandwidth telemetry and DNS latency diagnostics.',
      fullDescription:
        'PacketPulse Meter helps developers diagnose mobile API calls, inspect latency spikes, and measure foreground vs background data usage without root permissions.',
      latestVersionName: '1.1.5',
      latestVersionCode: 115,
      downloadCount: 920,
      repoId: 9900003,
      repoName: 'packetpulse-meter',
      releaseTags: ['1.1.5', '1.1.0'],
      tagSlugs: ['open-source', 'zero-trackers', 'kotlin'],
    },
  ];

  for (let idx = 0; idx < demoAppsData.length; idx++) {
    const item = demoAppsData[idx];
    const [insertedApp] = await db
      .insert(apps)
      .values({
        developerId: dev.id,
        categoryId: catMap.get(item.categorySlug) ?? null,
        slug: item.slug,
        name: item.name,
        packageName: item.packageName,
        shortDescription: item.shortDescription,
        fullDescription: item.fullDescription,
        status: 'published',
        isDemo: true,
        latestVersionName: item.latestVersionName,
        latestVersionCode: item.latestVersionCode,
        downloadCount: item.downloadCount,
        publishedAt: new Date(Date.now() - idx * 86400000 * 3),
      })
      .onConflictDoNothing()
      .returning();

    if (!insertedApp) continue;

    await db
      .insert(appRepositories)
      .values({
        appId: insertedApp.id,
        githubRepositoryId: item.repoId,
        owner: 'kiran-indie-lab',
        name: item.repoName,
        fullName: `kiran-indie-lab/${item.repoName}`,
        htmlUrl: `https://github.com/kiran-indie-lab/${item.repoName}`,
        description: item.shortDescription,
        defaultBranch: 'main',
        stargazersCount: 140 + idx * 35,
        lastSyncedAt: new Date(),
        syncStatus: 'success',
      })
      .onConflictDoNothing();

    await db
      .insert(appVerifications)
      .values({
        appId: insertedApp.id,
        githubConnected: true,
        repositoryVerified: true,
        platformReviewed: true,
        reviewNotes: 'Demo listing verified for preview',
        reviewedAt: new Date(),
      })
      .onConflictDoNothing();

    if (idx === 0 || idx === 1) {
      await db
        .insert(featuredApps)
        .values({
          appId: insertedApp.id,
          position: idx + 1,
          label: idx === 0 ? 'Editor Pick' : 'New Release',
        })
        .onConflictDoNothing();
    }

    for (const tSlug of item.tagSlugs) {
      if (tagIds[tSlug]) {
        await db
          .insert(appTags)
          .values({ appId: insertedApp.id, tagId: tagIds[tSlug] })
          .onConflictDoNothing();
      }
    }

    await db
      .insert(appScreenshots)
      .values([
        {
          appId: insertedApp.id,
          imageUrl: `svg://preview/${item.slug}/1`,
          caption: 'Primary workspace view',
          sortOrder: 1,
        },
        {
          appId: insertedApp.id,
          imageUrl: `svg://preview/${item.slug}/2`,
          caption: 'Release checksum inspector',
          sortOrder: 2,
        },
      ])
      .onConflictDoNothing();

    for (let rIdx = 0; rIdx < item.releaseTags.length; rIdx++) {
      const ver = item.releaseTags[rIdx];
      const githubReleaseId = item.repoId * 100 + rIdx + 1;
      const [rel] = await db
        .insert(releases)
        .values({
          appId: insertedApp.id,
          githubReleaseId,
          tagName: `v${ver}`,
          releaseName: `${item.name} v${ver}`,
          releaseNotes: `### What's New in v${ver}\n- Improved release metadata parsing and offline reliability\n- Reduced APK size and updated target SDK compatibility\n- Fixed layout spacing on compact Android viewports`,
          publishedAt: new Date(Date.now() - rIdx * 86400000 * 14),
          githubReleaseUrl: `https://github.com/kiran-indie-lab/${item.repoName}/releases/tag/v${ver}`,
          isPrerelease: false,
          isDraft: false,
          isLatest: rIdx === 0,
        })
        .onConflictDoNothing()
        .returning();

      if (!rel) continue;

      const shaSuffix = `${item.repoId}${rIdx}`.padEnd(64, 'a9f4c2b8103e7d56').slice(0, 64);
      const certFingerprint = `${item.repoId}cert`.padEnd(64, '4d2a9f10bc88e137').slice(0, 64);

      await db
        .insert(apkAssets)
        .values([
          {
            releaseId: rel.id,
            githubAssetId: githubReleaseId * 10 + 1,
            fileName: `${item.repoName}-v${ver}-universal.apk`,
            downloadUrl: `https://github.com/kiran-indie-lab/${item.repoName}/releases/download/v${ver}/${item.repoName}-v${ver}-universal.apk`,
            sizeBytes: 18_420_000 - rIdx * 350_000,
            apkFileSha256: shaSuffix,
            signingCertificateSha256: certFingerprint,
            packageName: item.packageName,
            versionName: ver,
            versionCode: Math.max(1, item.latestVersionCode - rIdx * 2),
            minSdk: 24,
            targetSdk: 35,
            architecture: 'universal',
          },
          {
            releaseId: rel.id,
            githubAssetId: githubReleaseId * 10 + 2,
            fileName: `${item.repoName}-v${ver}-arm64-v8a.apk`,
            downloadUrl: `https://github.com/kiran-indie-lab/${item.repoName}/releases/download/v${ver}/${item.repoName}-v${ver}-arm64-v8a.apk`,
            sizeBytes: 12_180_000 - rIdx * 220_000,
            apkFileSha256: `${shaSuffix.slice(0, 60)}8a64`,
            signingCertificateSha256: certFingerprint,
            packageName: item.packageName,
            versionName: ver,
            versionCode: Math.max(1, item.latestVersionCode - rIdx * 2),
            minSdk: 24,
            targetSdk: 35,
            architecture: 'arm64-v8a',
          },
        ])
        .onConflictDoNothing();
    }
  }
}
