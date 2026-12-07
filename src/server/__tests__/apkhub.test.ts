import crypto from 'node:crypto';
import { describe, expect, it, vi } from 'vitest';
import type { Request, Response } from 'express';
import {
  createOAuthState,
  decryptSecret,
  encryptSecret,
  signSessionToken,
  verifyGitHubWebhookSignature,
  verifyOAuthState,
  verifySessionToken,
} from '../crypto.ts';
import {
  detectArchitecture,
  extractSha256FromGitHubDigest,
  isSupportedApkAsset,
  isTrustedApkDownloadUrl,
  isTrustedGitHubDownloadUrl,
  parseHumanSizeBytes,
  parseVersionInfo,
} from '../apkMetadata.ts';
import {
  isValidFDroidPackageName,
  parseFDroidDirectoryHtml,
  parseFDroidPackageHtml,
  parseFDroidSearchResponse,
} from '../fdroidService.ts';
import { clearRateLimitBuckets, createRateLimiter } from '../rateLimit.ts';
import { requireAdmin, type AuthRequest } from '../authMiddleware.ts';
import { verifyRepoOwnership, type GitHubRepoSummary } from '../githubService.ts';

describe('APKHub Cryptographic & OAuth Security', () => {
  it('validates OAuth state and rejects tampered state', () => {
    const state = createOAuthState(42);
    const ok = verifyOAuthState(state);
    expect(ok.valid).toBe(true);
    expect(ok.userId).toBe(42);

    const tampered = `${state.split('.')[0]}.invalidSig`;
    expect(verifyOAuthState(tampered).valid).toBe(false);
    expect(verifyOAuthState('malformed').valid).toBe(false);
  });

  it('encrypts and decrypts GitHub tokens without exposing plaintext', () => {
    const token = 'gho_secret_token_value_12345';
    const encrypted = encryptSecret(token);
    expect(encrypted).not.toContain(token);
    expect(decryptSecret(encrypted)).toBe(token);
  });

  it('signs and verifies session bearer tokens', () => {
    const jwt = signSessionToken({ userId: 7, uid: 'github:1001', role: 'developer' });
    const verified = verifySessionToken(jwt);
    expect(verified).not.toBeNull();
    expect(verified?.userId).toBe(7);
    expect(verified?.role).toBe('developer');
    expect(verifySessionToken(`${jwt}tampered`)).toBeNull();
  });

  it('verifies valid GitHub webhook HMAC-SHA256 signatures and rejects invalid ones', () => {
    const secret = 'whsec_test_secret_123';
    const rawBody = Buffer.from(
      JSON.stringify({ action: 'published', repository: { id: 123 }, release: { id: 456, tag_name: 'v1.0.0' } }),
      'utf8'
    );
    const validSig = 'sha256=' + crypto.createHmac('sha256', secret).update(rawBody).digest('hex');

    expect(verifyGitHubWebhookSignature(rawBody, validSig, secret)).toBe(true);
    expect(verifyGitHubWebhookSignature(rawBody, 'sha256=deadbeef', secret)).toBe(false);
    expect(verifyGitHubWebhookSignature(Buffer.from('tampered'), validSig, secret)).toBe(false);
    expect(verifyGitHubWebhookSignature(rawBody, undefined, secret)).toBe(false);
  });
});

describe('APK Asset Detection, Architecture Parsing & SSRF Guards', () => {
  it('accepts .apk binaries and rejects .aab, source zips, and mapping files', () => {
    expect(isSupportedApkAsset('app-release.apk')).toBe(true);
    expect(isSupportedApkAsset('my-app-arm64-v8a-release.apk')).toBe(true);
    expect(isSupportedApkAsset('app-release.aab')).toBe(false);
    expect(isSupportedApkAsset('mapping.txt')).toBe(false);
    expect(isSupportedApkAsset('native-debug-symbols.zip')).toBe(false);
    expect(isSupportedApkAsset('app-release-mapping.apk')).toBe(false);
    expect(isSupportedApkAsset('checksums.sha256')).toBe(false);
  });

  it('detects Android ABI architecture variants accurately', () => {
    expect(detectArchitecture('pocketgit-arm64-v8a.apk')).toBe('arm64-v8a');
    expect(detectArchitecture('pocketgit-armeabi-v7a.apk')).toBe('armeabi-v7a');
    expect(detectArchitecture('pocketgit-x86_64.apk')).toBe('x86_64');
    expect(detectArchitecture('pocketgit-universal-release.apk')).toBe('universal');
  });

  it('parses versionName and numeric versionCode from release tags', () => {
    expect(parseVersionInfo('v1.4.2')).toEqual({ versionName: '1.4.2', versionCode: 10402 });
    expect(parseVersionInfo('2.1.0')).toEqual({ versionName: '2.1.0', versionCode: 20100 });
  });

  it('extracts valid 64-char SHA-256 digests and rejects malformed digests', () => {
    const validHex = 'a'.repeat(64);
    expect(extractSha256FromGitHubDigest(`sha256:${validHex}`)).toBe(validHex);
    expect(extractSha256FromGitHubDigest('sha256:short')).toBe('');
  });

  it('allows trusted GitHub HTTPS asset URLs and blocks SSRF targets', () => {
    expect(
      isTrustedGitHubDownloadUrl('https://github.com/owner/repo/releases/download/v1.0.0/app.apk')
    ).toBe(true);
    expect(
      isTrustedGitHubDownloadUrl('https://objects.githubusercontent.com/github-production-release-asset/123')
    ).toBe(true);
    expect(isTrustedGitHubDownloadUrl('http://127.0.0.1:3000/app.apk')).toBe(false);
    expect(isTrustedGitHubDownloadUrl('https://169.254.169.254/latest/meta-data')).toBe(false);
    expect(isTrustedGitHubDownloadUrl('https://evil.example.com/fake.apk')).toBe(false);
  });
});

describe('Rate Limiting & RBAC Authorization Guards', () => {
  it('enforces per-IP rate limits with 429 response', () => {
    clearRateLimitBuckets();
    const limiter = createRateLimiter({ windowMs: 60000, maxRequests: 2, keyPrefix: 'test' });
    const req = { ip: '198.51.100.10', headers: {} } as unknown as Request;

    const makeRes = () => {
      const headers: Record<string, string> = {};
      return {
        statusCode: 200,
        body: null as unknown,
        setHeader: (k: string, v: string) => {
          headers[k] = v;
        },
        status: function (code: number) {
          this.statusCode = code;
          return this;
        },
        json: function (payload: unknown) {
          this.body = payload;
          return this;
        },
      };
    };

    const next = vi.fn();
    limiter(req, makeRes() as unknown as Response, next);
    limiter(req, makeRes() as unknown as Response, next);
    expect(next).toHaveBeenCalledTimes(2);

    const thirdRes = makeRes();
    limiter(req, thirdRes as unknown as Response, next);
    expect(thirdRes.statusCode).toBe(429);
  });

  it('blocks non-admin developers from admin endpoints and allows admins', () => {
    const devReq = {
      currentUser: {
        id: 1,
        uid: 'u1',
        email: 'dev@example.com',
        name: 'Dev',
        avatarUrl: '',
        role: 'developer',
        isSuspended: false,
        developerId: 1,
        developerUsername: 'dev',
        githubConnected: true,
        githubLogin: 'dev',
      },
    } as AuthRequest;

    const resMock: {
      statusCode: number;
      status: (code: number) => typeof resMock;
      json: (body: unknown) => unknown;
    } = {
      statusCode: 200,
      status(code: number) {
        this.statusCode = code;
        return this;
      },
      json(body: unknown) {
        return body;
      },
    };

    const next = vi.fn();
    requireAdmin(devReq, resMock as unknown as Response, next);
    expect(resMock.statusCode).toBe(403);
    expect(next).not.toHaveBeenCalled();

    const adminReq = {
      currentUser: { ...devReq.currentUser!, role: 'admin' },
    } as AuthRequest;
    requireAdmin(adminReq, resMock as unknown as Response, next);
    expect(next).toHaveBeenCalledTimes(1);
  });

  it('allows repository owners and maintainers but blocks unrelated third-party repos', () => {
    const baseRepo: GitHubRepoSummary = {
      id: 1,
      name: 'my-apk',
      fullName: 'alice/my-apk',
      owner: 'alice',
      htmlUrl: 'https://github.com/alice/my-apk',
      description: '',
      defaultBranch: 'main',
      stargazersCount: 5,
      isPrivate: false,
      updatedAt: new Date().toISOString(),
      permissions: { admin: false, maintain: false, push: false },
    };

    expect(verifyRepoOwnership(baseRepo, 'alice')).toBe(true);
    expect(verifyRepoOwnership({ ...baseRepo, permissions: { push: true } }, 'bob')).toBe(true);
    expect(verifyRepoOwnership(baseRepo, 'bob')).toBe(false);
    expect(verifyRepoOwnership(baseRepo, '')).toBe(false);
  });
});

describe('F-Droid Open-Source Catalog Parsers & SSRF Guards', () => {
  it('validates package identifiers strictly and trusts only HTTPS F-Droid/GitHub hosts', () => {
    expect(isValidFDroidPackageName('org.schabi.newpipe')).toBe(true);
    expect(isValidFDroidPackageName('org.localsend.localsend_app')).toBe(true);
    expect(isValidFDroidPackageName('../secret')).toBe(false);
    expect(isValidFDroidPackageName('pkg?redirect=evil')).toBe(false);

    expect(isTrustedApkDownloadUrl('https://f-droid.org/repo/org.schabi.newpipe_1017.apk')).toBe(true);
    expect(isTrustedApkDownloadUrl('https://ftp.fau.de/fdroid/repo/org.schabi.newpipe_1017.apk')).toBe(true);
    expect(isTrustedApkDownloadUrl('http://f-droid.org/repo/app.apk')).toBe(false);
    expect(isTrustedApkDownloadUrl('https://169.254.169.254/repo/app.apk')).toBe(false);
  });

  it('parses human-readable APK size strings into bytes', () => {
    expect(parseHumanSizeBytes('16 MiB')).toBe(16 * 1024 * 1024);
    expect(parseHumanSizeBytes('512 KiB')).toBe(512 * 1024);
    expect(parseHumanSizeBytes('2.5 MB')).toBe(2500000);
    expect(parseHumanSizeBytes('unknown')).toBe(0);
  });

  it('parses F-Droid search API responses safely', () => {
    const parsed = parseFDroidSearchResponse({
      apps: [
        {
          name: 'LocalSend',
          summary: 'Share files with nearby devices',
          icon: 'https://f-droid.org/repo/org.localsend.localsend_app/en-US/icon.png',
          url: 'https://f-droid.org/en/packages/org.localsend.localsend_app',
        },
        {
          name: 'BadEntry',
          summary: 'Ignored',
          icon: 'http://insecure.local/icon.png',
          url: 'https://f-droid.org/en/packages/invalid/../pkg',
        },
      ],
    });
    expect(parsed).toHaveLength(1);
    expect(parsed[0]).toMatchObject({
      packageName: 'org.localsend.localsend_app',
      name: 'LocalSend',
      fdroidUrl: 'https://f-droid.org/en/packages/org.localsend.localsend_app/',
    });
  });

  it('parses F-Droid package HTML metadata and APK releases accurately', () => {
    const sampleHtml = `
      <img class="package-icon" src="https://f-droid.org/repo/org.schabi.newpipe/en-US/icon.png">
      <h3 class="package-name">NewPipe</h3>
      <div class="package-summary">Lightweight video player</div>
      <div class="package-description" dir="auto">Watch videos offline.<br>Zero tracking.</div>
      <li id="author"><a href="mailto:dev@example.com">Team NewPipe</a></li>
      <li id="license"><a href="https://gnu.org">GPL-3.0</a></li>
      <li id="website"><a href="https://newpipe.net">Website</a></li>
      <li id="source_code"><a href="https://github.com/TeamNewPipe/NewPipe">Source Code</a></li>
      <li class="js_slide screenshot"><img src="https://f-droid.org/repo/org.schabi.newpipe/en-US/phoneScreenshots/01.png"></li>
      <li class="package-version" id="latest">
        <div class="package-version-header"><b>Version 0.29.3</b> (1017) Added on Nov 13, 2026</div>
        <p class="package-version-nativecode"><code class="package-nativecode">arm64-v8a</code><code class="package-nativecode">x86_64</code></p>
        <p class="package-version-requirement">This version requires Android 6.0 or newer.</p>
        <p class="package-version-download"><b><a href="https://f-droid.org/repo/org.schabi.newpipe_1017.apk">Download APK</a></b> 16 MiB</p>
      </li>
    `;

    const detail = parseFDroidPackageHtml('org.schabi.newpipe', sampleHtml, { suggestedVersionCode: 1017 });
    expect(detail.name).toBe('NewPipe');
    expect(detail.authorName).toBe('Team NewPipe');
    expect(detail.licenseName).toBe('GPL-3.0');
    expect(detail.sourceCodeUrl).toBe('https://github.com/TeamNewPipe/NewPipe');
    expect(detail.screenshots).toEqual(['https://f-droid.org/repo/org.schabi.newpipe/en-US/phoneScreenshots/01.png']);
    expect(detail.releases).toHaveLength(1);
    expect(detail.releases[0]).toMatchObject({
      versionName: '0.29.3',
      versionCode: 1017,
      sizeBytes: 16 * 1024 * 1024,
      minSdk: 23,
      architectures: ['arm64-v8a', 'x86_64'],
      downloadUrl: 'https://f-droid.org/repo/org.schabi.newpipe_1017.apk',
    });
  });

  it('parses F-Droid directory and category index pages accurately', () => {
    const dirHtml = `
      <a class="package-header" href="/en/packages/com.torchclient.game/">
        <img class="package-icon" src="https://f-droid.org/repo/com.torchclient.game/en-US/icon.png" />
        <div class="package-info">
          <h4 class="package-name">Torch Client</h4>
          <div class="package-desc"><span class="package-summary">Minecraft client in Rust</span></div>
        </div>
      </a>
      <a class="package-header" href="/en/packages/bad/../pkg/">
        <img class="package-icon" src="http://evil.local/icon.png" />
        <div class="package-info"><h4 class="package-name">Bad</h4></div>
      </a>
    `;

    const items = parseFDroidDirectoryHtml(dirHtml, 'Open Source Games');
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({
      packageName: 'com.torchclient.game',
      name: 'Torch Client',
      summary: 'Minecraft client in Rust',
      categoryName: 'Open Source Games',
      iconUrl: 'https://f-droid.org/repo/com.torchclient.game/en-US/icon.png',
    });
  });
});
