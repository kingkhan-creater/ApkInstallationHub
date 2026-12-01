import crypto from 'node:crypto';
import { Readable } from 'node:stream';

export type ApkArchitecture = 'universal' | 'arm64-v8a' | 'armeabi-v7a' | 'x86_64' | 'x86';

const ALLOWED_GITHUB_HOSTS = new Set([
  'github.com',
  'api.github.com',
  'objects.githubusercontent.com',
  'release-assets.githubusercontent.com',
  'github-releases.githubusercontent.com',
]);

const IGNORED_EXTENSIONS = [
  '.aab',
  '.zip',
  '.tar.gz',
  '.tgz',
  '.sha256',
  '.sha512',
  '.md5',
  '.asc',
  '.sig',
  '.txt',
  '.json',
  '.dm',
  '.idsig',
  '.apk.idsig',
];

export function isSupportedApkAsset(fileName: string): boolean {
  const lower = fileName.trim().toLowerCase();
  if (!lower.endsWith('.apk')) return false;
  if (lower.includes('mapping') || lower.includes('symbols') || lower.includes('debug-symbols')) {
    return false;
  }
  for (const ext of IGNORED_EXTENSIONS) {
    if (lower.endsWith(ext)) return false;
  }
  return true;
}

export function detectArchitecture(fileName: string): ApkArchitecture {
  const lower = fileName.toLowerCase();
  if (lower.includes('arm64-v8a') || lower.includes('arm64') || lower.includes('aarch64')) {
    return 'arm64-v8a';
  }
  if (lower.includes('armeabi-v7a') || lower.includes('armv7') || lower.includes('armeabi')) {
    return 'armeabi-v7a';
  }
  if (lower.includes('x86_64') || lower.includes('amd64')) {
    return 'x86_64';
  }
  if (lower.includes('x86')) {
    return 'x86';
  }
  return 'universal';
}

export function parseVersionInfo(tagName: string, fileName?: string): { versionName: string; versionCode: number } {
  const cleanedTag = tagName.replace(/^v/i, '').trim();
  const match = cleanedTag.match(/(\d+)\.(\d+)(?:\.(\d+))?/);
  if (match) {
    const major = parseInt(match[1], 10);
    const minor = parseInt(match[2], 10);
    const patch = match[3] ? parseInt(match[3], 10) : 0;
    const versionCode = major * 10000 + minor * 100 + patch;
    return { versionName: cleanedTag, versionCode };
  }
  if (fileName) {
    const fileMatch = fileName.match(/(\d+)\.(\d+)(?:\.(\d+))?/);
    if (fileMatch) {
      const major = parseInt(fileMatch[1], 10);
      const minor = parseInt(fileMatch[2], 10);
      const patch = fileMatch[3] ? parseInt(fileMatch[3], 10) : 0;
      return { versionName: fileMatch[0], versionCode: major * 10000 + minor * 100 + patch };
    }
  }
  return { versionName: cleanedTag || '1.0.0', versionCode: 1 };
}

export function isTrustedGitHubDownloadUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') return false;
    return ALLOWED_GITHUB_HOSTS.has(parsed.hostname.toLowerCase());
  } catch {
    return false;
  }
}

export function extractSha256FromGitHubDigest(digest?: string | null): string {
  if (!digest || typeof digest !== 'string') return '';
  const cleaned = digest.trim().toLowerCase();
  if (cleaned.startsWith('sha256:')) {
    const hex = cleaned.slice('sha256:'.length);
    if (/^[0-9a-f]{64}$/.test(hex)) return hex;
  }
  if (/^[0-9a-f]{64}$/.test(cleaned)) return cleaned;
  return '';
}

/**
 * Streams remote GitHub APK bytes in memory to compute the exact SHA-256
 * checksum without persisting any APK binary to server storage.
 */
export async function computeRemoteApkSha256(
  downloadUrl: string,
  sizeBytes: number,
  githubToken?: string
): Promise<string> {
  if (!isTrustedGitHubDownloadUrl(downloadUrl)) {
    return '';
  }
  // Cap streaming checksum calculation at 180MB to avoid exhausting serverless memory/timeout
  if (sizeBytes > 180 * 1024 * 1024) {
    return '';
  }
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 25000);
  try {
    const headers: Record<string, string> = {
      'User-Agent': 'APKHub-Verifier/1.0',
      Accept: 'application/octet-stream',
    };
    if (githubToken) {
      headers.Authorization = `Bearer ${githubToken}`;
    }
    const response = await fetch(downloadUrl, {
      headers,
      redirect: 'follow',
      signal: controller.signal,
    });
    if (!response.ok || !response.body) {
      return '';
    }
    // Verify final redirected URL is also on an allowed GitHub host
    if (response.url && !isTrustedGitHubDownloadUrl(response.url)) {
      return '';
    }

    const hash = crypto.createHash('sha256');
    const nodeStream = Readable.fromWeb(response.body as unknown as import('node:stream/web').ReadableStream);
    for await (const chunk of nodeStream) {
      hash.update(chunk as Buffer);
    }
    return hash.digest('hex');
  } catch {
    return '';
  } finally {
    clearTimeout(timeout);
  }
}
