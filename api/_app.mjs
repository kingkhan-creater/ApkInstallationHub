// src/server/app.ts
import express5 from "express";
import cookieParser from "cookie-parser";

// src/server/routes/authRoutes.ts
import express from "express";

// src/server/crypto.ts
import crypto from "node:crypto";
var EPHEMERAL_KEY = crypto.randomBytes(32);
function getSecretKey() {
  const raw = process.env.SESSION_SECRET || process.env.GITHUB_CLIENT_SECRET || "";
  if (raw.length >= 16) {
    return crypto.createHash("sha256").update(raw).digest();
  }
  return EPHEMERAL_KEY;
}
function encryptSecret(plaintext) {
  if (!plaintext) return "";
  const key = getSecretKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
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
    const dec = crypto.createDecipheriv("aes-256-gcm", key, iv);
    dec.setAuthTag(tag);
    return Buffer.concat([dec.update(encrypted), dec.final()]).toString("utf8");
  } catch {
    return "";
  }
}
function createOAuthState(userId) {
  const nonce = crypto.randomBytes(16).toString("hex");
  const payload = {
    nonce,
    userId: userId ?? null,
    exp: Math.floor(Date.now() / 1e3) + 600
  };
  const encoded = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const sig = crypto.createHmac("sha256", getSecretKey()).update(encoded).digest("base64url");
  return `${encoded}.${sig}`;
}
function verifyOAuthState(state) {
  if (!state || !state.includes(".")) return { valid: false, userId: null };
  const [encoded, sig] = state.split(".");
  if (!encoded || !sig) return { valid: false, userId: null };
  const expected = crypto.createHmac("sha256", getSecretKey()).update(encoded).digest("base64url");
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expected);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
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
  const expected = "sha256=" + crypto.createHmac("sha256", secret).update(rawBody).digest("hex");
  const providedBuf = Buffer.from(signatureHeader, "utf8");
  const expectedBuf = Buffer.from(expected, "utf8");
  if (providedBuf.length !== expectedBuf.length) return false;
  return crypto.timingSafeEqual(providedBuf, expectedBuf);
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

// src/server/routes/authRoutes.ts
var { Router } = express;
var authRoutes = Router();
var authRateLimiter = createRateLimiter({
  windowMs: 60 * 1e3,
  maxRequests: 40,
  keyPrefix: "auth"
});
var GITHUB_SESSION_COOKIE = "apkhub_gh_session";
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
function sealGitHubSession(payload) {
  const withExp = {
    ...payload,
    exp: Math.floor(Date.now() / 1e3) + 60 * 60 * 24 * 7
  };
  return encryptSecret(JSON.stringify(withExp));
}
function extractGitHubSession(req) {
  const headerToken = typeof req.headers["x-github-sealed-token"] === "string" ? req.headers["x-github-sealed-token"].trim() : "";
  const cookieToken = typeof req.cookies?.[GITHUB_SESSION_COOKIE] === "string" ? req.cookies[GITHUB_SESSION_COOKIE] : "";
  const sealed = headerToken || cookieToken;
  if (!sealed) return null;
  const decrypted = decryptSecret(sealed);
  if (!decrypted) return null;
  try {
    const parsed = JSON.parse(decrypted);
    if (!parsed.token || !parsed.login || !parsed.exp || parsed.exp < Math.floor(Date.now() / 1e3)) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}
function toPublicGitHubSummary(session) {
  if (!session) {
    return {
      connected: false,
      login: null,
      avatarUrl: null,
      profileUrl: null,
      name: null,
      bio: null
    };
  }
  return {
    connected: true,
    login: session.login,
    avatarUrl: session.avatarUrl,
    profileUrl: session.profileUrl,
    name: session.name,
    bio: session.bio
  };
}
function setGitHubSessionCookie(res, sealed) {
  res.cookie(GITHUB_SESSION_COOKIE, sealed, {
    httpOnly: true,
    secure: true,
    sameSite: "none",
    partitioned: true,
    maxAge: 7 * 24 * 60 * 60 * 1e3
  });
}
authRoutes.get("/me", (req, res) => {
  const session = extractGitHubSession(req);
  res.json({
    github: toPublicGitHubSummary(session),
    githubOAuthConfigured: Boolean(process.env.GITHUB_CLIENT_ID && process.env.GITHUB_CLIENT_SECRET),
    githubCallbackUrl: getGitHubCallbackUrl()
  });
});
authRoutes.get("/github/url", authRateLimiter, (_req, res) => {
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
  const state = createOAuthState();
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
authRoutes.post("/github/pat", authRateLimiter, async (req, res) => {
  try {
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
    const sealed = sealGitHubSession({
      token,
      login: ghUser.login,
      avatarUrl: ghUser.avatar_url || "",
      profileUrl: ghUser.html_url || "",
      name: ghUser.name || ghUser.login,
      bio: ghUser.bio || ""
    });
    setGitHubSessionCookie(res, sealed);
    res.json({
      sealedToken: sealed,
      github: {
        connected: true,
        login: ghUser.login,
        avatarUrl: ghUser.avatar_url || "",
        profileUrl: ghUser.html_url || "",
        name: ghUser.name || ghUser.login,
        bio: ghUser.bio || ""
      }
    });
  } catch (error) {
    console.error("POST /api/auth/github/pat error:", error);
    res.status(500).json({ error: "We couldn't connect your GitHub account. Please try again." });
  }
});
authRoutes.post("/github/disconnect", (_req, res) => {
  res.clearCookie(GITHUB_SESSION_COOKIE, {
    httpOnly: true,
    secure: true,
    sameSite: "none"
  });
  res.json({ ok: true });
});
authRoutes.post("/logout", (_req, res) => {
  res.clearCookie(GITHUB_SESSION_COOKIE, {
    httpOnly: true,
    secure: true,
    sameSite: "none"
  });
  res.clearCookie("apkhub_session", {
    httpOnly: true,
    secure: true,
    sameSite: "none"
  });
  res.json({ ok: true });
});
async function handleGitHubOAuthCallback(req, res) {
  const code = typeof req.query.code === "string" ? req.query.code : "";
  const state = typeof req.query.state === "string" ? req.query.state : "";
  const renderResultPage = (ok, message, sealedToken) => {
    const safeMsg = message.replace(/[<>&'"]/g, "");
    const payload = {
      type: ok ? "OAUTH_AUTH_SUCCESS" : "OAUTH_AUTH_ERROR",
      sealedToken: sealedToken || null,
      error: ok ? null : safeMsg
    };
    const fallbackPath = ok ? "/dashboard?ghConnected=1" : `/login?authError=${encodeURIComponent(safeMsg)}`;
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
    const sealed = sealGitHubSession({
      token: tokenJson.access_token,
      login: ghUser.login,
      avatarUrl: ghUser.avatar_url || "",
      profileUrl: ghUser.html_url || "",
      name: ghUser.name || ghUser.login,
      bio: ghUser.bio || ""
    });
    setGitHubSessionCookie(res, sealed);
    return renderResultPage(true, "GitHub connected successfully. Redirecting...", sealed);
  } catch (error) {
    console.error("GitHub OAuth callback error:", error);
    return renderResultPage(false, "We couldn't connect your GitHub account. Please try again.");
  }
}

// src/server/routes/githubRoutes.ts
import express2 from "express";

// src/server/apkMetadata.ts
import crypto2 from "node:crypto";
import { Readable } from "node:stream";
var ALLOWED_GITHUB_HOSTS = /* @__PURE__ */ new Set([
  "github.com",
  "api.github.com",
  "objects.githubusercontent.com",
  "release-assets.githubusercontent.com",
  "github-releases.githubusercontent.com"
]);
var ALLOWED_FDROID_HOSTS = /* @__PURE__ */ new Set([
  "f-droid.org",
  "ftp.fau.de"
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
function parseHumanSizeBytes(rawSize) {
  const m = String(rawSize || "").trim().match(/([0-9]+(?:\.[0-9]+)?)\s*(KiB|MiB|GiB|KB|MB|GB|B)/i);
  if (!m) return 0;
  const val = parseFloat(m[1]);
  if (!Number.isFinite(val) || val < 0) return 0;
  const unit = m[2].toLowerCase();
  if (unit === "gib") return Math.round(val * 1024 * 1024 * 1024);
  if (unit === "gb") return Math.round(val * 1e3 * 1e3 * 1e3);
  if (unit === "mib") return Math.round(val * 1024 * 1024);
  if (unit === "mb") return Math.round(val * 1e3 * 1e3);
  if (unit === "kib") return Math.round(val * 1024);
  if (unit === "kb") return Math.round(val * 1e3);
  return Math.round(val);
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
function isTrustedFDroidDownloadUrl(rawUrl) {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== "https:") return false;
    return ALLOWED_FDROID_HOSTS.has(parsed.hostname.toLowerCase());
  } catch {
    return false;
  }
}
function isTrustedApkDownloadUrl(rawUrl) {
  return isTrustedGitHubDownloadUrl(rawUrl) || isTrustedFDroidDownloadUrl(rawUrl);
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
async function computeRemoteApkSha256(downloadUrl, sizeBytes, githubToken, timeoutMs = 25e3) {
  if (!isTrustedApkDownloadUrl(downloadUrl)) {
    return "";
  }
  if (sizeBytes > 180 * 1024 * 1024) {
    return "";
  }
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const headers = {
      "User-Agent": "APKHub-Verifier/1.0",
      Accept: "application/octet-stream"
    };
    if (githubToken && isTrustedGitHubDownloadUrl(downloadUrl)) {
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
    if (response.url && !isTrustedApkDownloadUrl(response.url)) {
      return "";
    }
    const hash = crypto2.createHash("sha256");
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

// src/server/githubService.ts
function verifyRepoOwnership(repo, githubLogin) {
  const loginLower = githubLogin.trim().toLowerCase();
  if (!loginLower) return false;
  if (repo.owner.trim().toLowerCase() === loginLower) {
    return true;
  }
  return Boolean(repo.permissions?.admin || repo.permissions?.maintain || repo.permissions?.push);
}
var GitHubApiError = class extends Error {
  constructor(message, statusCode) {
    super(message);
    this.statusCode = statusCode;
  }
};
function parseGitHubRepoSlug(input) {
  const cleaned = input.trim().replace(/\.git$/i, "").replace(/\/+$/, "");
  const urlMatch = cleaned.match(/^https?:\/\/github\.com\/([^/\s]+)\/([^/\s]+)/i);
  if (urlMatch) {
    return { owner: urlMatch[1], repo: urlMatch[2] };
  }
  const slashMatch = cleaned.match(/^([^/\s]+)\/([^/\s]+)$/);
  if (slashMatch) {
    return { owner: slashMatch[1], repo: slashMatch[2] };
  }
  return null;
}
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
        "GitHub temporarily limited API requests. Connect a GitHub account or try syncing again shortly.",
        429
      );
    }
  }
  if (res.status === 401 || res.status === 404) {
    throw new GitHubApiError(
      "This repository was not found or is not accessible. Check owner/repo or reconnect GitHub.",
      res.status
    );
  }
  if (!res.ok) {
    throw new GitHubApiError(`GitHub API returned status ${res.status}.`, res.status);
  }
  return await res.json();
}
async function fetchUserGitHubRepos(token) {
  const raw = await githubFetch(
    "https://api.github.com/user/repos?sort=updated&per_page=100&affiliation=owner,collaborator,organization_member",
    token
  );
  return raw.filter((r) => !r.permissions || r.permissions.admin || r.permissions.maintain || r.permissions.push).map((r) => ({
    id: r.id,
    name: r.name,
    fullName: r.full_name,
    owner: r.owner.login,
    htmlUrl: r.html_url,
    description: r.description || "",
    defaultBranch: r.default_branch || "main",
    stargazersCount: r.stargazers_count || 0,
    isPrivate: r.private,
    updatedAt: r.updated_at,
    permissions: r.permissions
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
    updatedAt: r.updated_at,
    permissions: r.permissions
  };
}
async function fetchGitHubReleases(owner, repo, token) {
  return githubFetch(
    `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/releases?per_page=20`,
    token
  );
}
async function inspectRepositoryReleases(params) {
  const { owner, repo, token, computeChecksums = false } = params;
  const [repository, rawReleases] = await Promise.all([
    fetchGitHubRepo(owner, repo, token),
    fetchGitHubReleases(owner, repo, token)
  ]);
  const warnings = [];
  const releases = [];
  for (const rel of rawReleases) {
    if (rel.draft) continue;
    const versionInfo = parseVersionInfo(rel.tag_name);
    const validAssets = (rel.assets || []).filter(
      (a) => isSupportedApkAsset(a.name) && isTrustedGitHubDownloadUrl(a.browser_download_url)
    );
    if (validAssets.length === 0) {
      warnings.push(`Release ${rel.tag_name}: no supported .apk asset attached.`);
    }
    const apkAssets = [];
    for (const asset of validAssets) {
      let sha256 = extractSha256FromGitHubDigest(asset.digest);
      if (!sha256 && computeChecksums && apkAssets.length < 12) {
        sha256 = await computeRemoteApkSha256(asset.browser_download_url, asset.size, token);
      }
      const assetVersion = parseVersionInfo(rel.tag_name, asset.name);
      apkAssets.push({
        githubAssetId: asset.id,
        fileName: asset.name,
        downloadUrl: asset.browser_download_url,
        sizeBytes: asset.size,
        apkFileSha256: sha256,
        architecture: detectArchitecture(asset.name),
        versionName: assetVersion.versionName,
        versionCode: assetVersion.versionCode
      });
    }
    releases.push({
      githubReleaseId: rel.id,
      tagName: rel.tag_name,
      releaseName: rel.name || rel.tag_name,
      releaseNotes: rel.body || "",
      publishedAt: rel.published_at || rel.created_at,
      githubReleaseUrl: rel.html_url,
      isPrerelease: rel.prerelease,
      isDraft: rel.draft,
      versionName: versionInfo.versionName,
      versionCode: versionInfo.versionCode,
      apkAssets
    });
  }
  return { repository, releases, warnings };
}

// src/server/routes/githubRoutes.ts
var { Router: Router2 } = express2;
var githubRoutes = Router2();
var githubRateLimiter = createRateLimiter({
  windowMs: 60 * 1e3,
  maxRequests: 40,
  keyPrefix: "github-proxy"
});
githubRoutes.get("/repos", githubRateLimiter, async (req, res) => {
  try {
    const ghSession = extractGitHubSession(req);
    if (!ghSession) {
      return res.json({ repos: [] });
    }
    const repos = await fetchUserGitHubRepos(ghSession.token);
    return res.json({ repos });
  } catch (error) {
    if (error instanceof GitHubApiError) {
      return res.status(error.statusCode).json({ error: error.message });
    }
    console.error("GET /api/github/repos error:", error);
    return res.status(500).json({ error: "Unable to fetch GitHub repositories." });
  }
});
githubRoutes.get("/inspect", githubRateLimiter, async (req, res) => {
  try {
    const fullName = typeof req.query.fullName === "string" ? req.query.fullName : "";
    const parsed = parseGitHubRepoSlug(fullName);
    if (!parsed) {
      return res.status(400).json({ error: "Enter a valid GitHub repository as owner/repo or https://github.com/owner/repo." });
    }
    const ghSession = extractGitHubSession(req);
    if (!ghSession) {
      return res.status(401).json({
        error: "Connect your GitHub account first so APKHub can verify that you own or maintain this repository."
      });
    }
    const result = await inspectRepositoryReleases({
      owner: parsed.owner,
      repo: parsed.repo,
      token: ghSession.token,
      computeChecksums: false
    });
    if (!verifyRepoOwnership(result.repository, ghSession.login)) {
      return res.status(403).json({
        error: `Repository ownership verification failed: @${ghSession.login} does not own or have push access to ${result.repository.fullName}. You can only publish repositories you own or maintain.`
      });
    }
    return res.json(result);
  } catch (error) {
    if (error instanceof GitHubApiError) {
      return res.status(error.statusCode).json({ error: error.message });
    }
    console.error("GET /api/github/inspect error:", error);
    return res.status(500).json({ error: "Unable to inspect repository on GitHub." });
  }
});
githubRoutes.post("/sync-preview", githubRateLimiter, async (req, res) => {
  try {
    const fullName = typeof req.body?.fullName === "string" ? req.body.fullName : "";
    const parsed = parseGitHubRepoSlug(fullName);
    if (!parsed) {
      return res.status(400).json({ error: "Valid repository owner/name is required." });
    }
    const ghSession = extractGitHubSession(req);
    if (!ghSession) {
      return res.status(401).json({
        error: "Connect your GitHub account first so APKHub can verify repository ownership before syncing releases."
      });
    }
    const result = await inspectRepositoryReleases({
      owner: parsed.owner,
      repo: parsed.repo,
      token: ghSession.token,
      computeChecksums: true
    });
    if (!verifyRepoOwnership(result.repository, ghSession.login)) {
      return res.status(403).json({
        error: `Repository ownership verification failed: @${ghSession.login} does not own or have push access to ${result.repository.fullName}.`
      });
    }
    return res.json(result);
  } catch (error) {
    if (error instanceof GitHubApiError) {
      return res.status(error.statusCode).json({ error: error.message });
    }
    console.error("POST /api/github/sync-preview error:", error);
    return res.status(500).json({ error: "Failed to synchronize releases from GitHub." });
  }
});

// src/server/routes/fdroidRoutes.ts
import express3 from "express";

// src/server/fdroidService.ts
var PACKAGE_NAME_RE = /^[a-zA-Z0-9_.]+$/;
var CACHE_TTL_MS = 10 * 60 * 1e3;
var FDroidApiError = class extends Error {
  constructor(message, statusCode = 502) {
    super(message);
    this.statusCode = statusCode;
  }
};
var CURATED_FDROID_PACKAGES = [
  {
    packageName: "org.schabi.newpipe",
    name: "NewPipe",
    summary: "Lightweight privacy-friendly video & audio player frontend",
    categorySlug: "media"
  },
  {
    packageName: "org.localsend.localsend_app",
    name: "LocalSend",
    summary: "Share files securely with nearby devices over local Wi-Fi without internet",
    categorySlug: "utilities"
  },
  {
    packageName: "de.danoeh.antennapod",
    name: "AntennaPod",
    summary: "Open-source podcast player and subscription manager",
    categorySlug: "media"
  },
  {
    packageName: "org.breezyweather",
    name: "Breezy Weather",
    summary: "Material Design weather app with multiple open forecast providers",
    categorySlug: "utilities"
  },
  {
    packageName: "org.fossify.gallery",
    name: "Fossify Gallery",
    summary: "Offline photo and video organizer with built-in image editor",
    categorySlug: "media"
  },
  {
    packageName: "org.mozilla.fennec_fdroid",
    name: "Fennec F-Droid",
    summary: "Privacy-enhanced open-source mobile browser based on Firefox",
    categorySlug: "security-privacy"
  },
  {
    packageName: "app.organicmaps",
    name: "Organic Maps",
    summary: "Offline OpenStreetMap turn-by-turn navigation without trackers",
    categorySlug: "utilities"
  }
];
var searchCache = /* @__PURE__ */ new Map();
var browseCache = /* @__PURE__ */ new Map();
var packageCache = /* @__PURE__ */ new Map();
var APKHUB_CATEGORY_TO_FDROID_SLUGS = {
  "developer-tools": { slugs: ["development", "code-forge"], categoryName: "Developer Tools" },
  productivity: { slugs: ["note", "task", "writing"], categoryName: "Productivity" },
  utilities: { slugs: ["system", "file-manager", "calculator"], categoryName: "Utilities" },
  media: { slugs: ["multimedia", "gallery", "local-media-player"], categoryName: "Media & Audio" },
  "security-privacy": { slugs: ["security", "password-2fa", "vpn-proxy"], categoryName: "Security & Privacy" },
  "open-source-games": { slugs: ["casual-game", "puzzle-game", "action-game"], categoryName: "Open Source Games" }
};
function isValidFDroidPackageName(packageName) {
  const cleaned = String(packageName || "").trim();
  return cleaned.length >= 3 && cleaned.length <= 150 && PACKAGE_NAME_RE.test(cleaned);
}
function decodeHtmlEntities(input) {
  return String(input || "").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&#x27;/gi, "'").replace(/&#124;/g, "|").replace(/&nbsp;/g, " ");
}
function htmlToPlainText(html) {
  return decodeHtmlEntities(
    String(html || "").replace(/<\s*br\s*\/?>/gi, "\n").replace(/<\/\s*(p|li|div|h[1-6]|tr)\s*>/gi, "\n").replace(/<li[^>]*>/gi, "\u2022 ").replace(/<[^>]+>/g, "")
  ).replace(/\r/g, "").replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
}
function androidVersionToSdk(versionStr) {
  const num = parseFloat(versionStr);
  if (!Number.isFinite(num)) return 24;
  if (num >= 15) return 35;
  if (num >= 14) return 34;
  if (num >= 13) return 33;
  if (num >= 12) return 31;
  if (num >= 11) return 30;
  if (num >= 10) return 29;
  if (num >= 9) return 28;
  if (num >= 8.1) return 27;
  if (num >= 8) return 26;
  if (num >= 7.1) return 25;
  if (num >= 7) return 24;
  if (num >= 6) return 23;
  if (num >= 5) return 21;
  return 21;
}
function normalizeFDroidAssetUrl(rawUrl) {
  const trimmed = String(rawUrl || "").trim();
  if (!trimmed) return "";
  if (trimmed.startsWith("/")) {
    return `https://f-droid.org${trimmed}`;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "https:") return "";
    if (!isTrustedFDroidDownloadUrl(trimmed)) return "";
    return parsed.toString();
  } catch {
    return "";
  }
}
function parseFDroidDirectoryHtml(html, defaultCategoryName = "Open Source") {
  const blocks = String(html || "").split(/<a class="package-header"/).slice(1);
  const items = [];
  const seen = /* @__PURE__ */ new Set();
  for (const block of blocks) {
    const pkgMatch = block.match(/href="\/en\/packages\/([a-zA-Z0-9_.]+)\/"/);
    const packageName = pkgMatch?.[1] || "";
    if (!isValidFDroidPackageName(packageName) || seen.has(packageName)) continue;
    seen.add(packageName);
    const iconMatch = block.match(/<img class="package-icon"[^>]*src="([^"]+)"/);
    const nameMatch = block.match(/<h4 class="package-name"[^>]*>([\s\S]*?)<\/h4>/);
    const summaryMatch = block.match(/<span class="package-summary"[^>]*>([\s\S]*?)<\/span>/);
    const iconUrl = normalizeFDroidAssetUrl(iconMatch?.[1] || "");
    const name = htmlToPlainText(nameMatch?.[1] || "") || packageName;
    const summary = htmlToPlainText(summaryMatch?.[1] || "") || "Open-source Android app on F-Droid";
    items.push({
      packageName,
      name,
      summary,
      iconUrl,
      fdroidUrl: `https://f-droid.org/en/packages/${packageName}/`,
      categoryName: defaultCategoryName
    });
  }
  return items;
}
function parseFDroidSearchResponse(payload) {
  const rawApps = payload && typeof payload === "object" && Array.isArray(payload.apps) ? payload.apps : [];
  const items = [];
  const seen = /* @__PURE__ */ new Set();
  for (const entry of rawApps) {
    if (!entry || typeof entry !== "object") continue;
    const row = entry;
    const urlStr = typeof row.url === "string" ? row.url.trim() : "";
    const pkgMatch = urlStr.match(/\/packages\/([a-zA-Z0-9_.]+)\/?$/);
    const packageName = pkgMatch?.[1] || "";
    if (!isValidFDroidPackageName(packageName) || seen.has(packageName)) continue;
    seen.add(packageName);
    const iconUrl = typeof row.icon === "string" && /^https:\/\//i.test(row.icon) ? row.icon.trim() : "";
    items.push({
      packageName,
      name: decodeHtmlEntities(typeof row.name === "string" ? row.name.trim() : packageName) || packageName,
      summary: decodeHtmlEntities(typeof row.summary === "string" ? row.summary.trim() : "") || "Open-source Android app on F-Droid",
      iconUrl,
      fdroidUrl: `https://f-droid.org/en/packages/${packageName}/`,
      categoryName: "Open Source"
    });
    if (items.length >= 40) break;
  }
  return items;
}
function parseFDroidPackageHtml(packageName, html, apiMeta) {
  const nameMatch = html.match(/<h3 class="package-name"[^>]*>([\s\S]*?)<\/h3>/);
  const summaryMatch = html.match(/<div class="package-summary"[^>]*>([\s\S]*?)<\/div>/);
  const descMatch = html.match(/<div class="package-description"[^>]*>([\s\S]*?)<\/div>/);
  const iconMatch = html.match(/<img class="package-icon"[^>]*src="([^"]+)"/);
  const whatsNewTopMatch = html.match(
    /<div class="package-whats-new"[^>]*id="whats_new"[^>]*>[\s\S]*?<div dir="auto">([\s\S]*?)<\/div>/
  );
  const authorMatch = html.match(/id="author"[\s\S]*?<a[^>]*>([\s\S]*?)<\/a>/);
  const licenseMatch = html.match(/id="license"[\s\S]*?<a[^>]*>([\s\S]*?)<\/a>/);
  const websiteMatch = html.match(/id="website"[\s\S]*?<a[^>]*href="([^"]+)"/);
  const sourceMatch = html.match(/id="source_code"[\s\S]*?<a[^>]*href="([^"]+)"/);
  const shotSet = /* @__PURE__ */ new Set();
  const phoneShots = [];
  const otherShots = [];
  for (const m of html.matchAll(/<li class="js_slide screenshot">\s*<img[^>]*src="([^"]+)"/g)) {
    const clean = normalizeFDroidAssetUrl(m[1]);
    if (!clean || shotSet.has(clean)) continue;
    shotSet.add(clean);
    if (clean.includes("phoneScreenshots")) phoneShots.push(clean);
    else otherShots.push(clean);
  }
  const screenshots = [...phoneShots, ...otherShots].slice(0, 6);
  const chunks = html.split(/<li class="package-version"[^>]*>/).slice(1);
  const releases = [];
  for (const chunk of chunks) {
    const versionBlockMatch = chunk.match(/<b>\s*Version\s+([^<]+)<\/b>\s*\((\d+)\)/i);
    if (!versionBlockMatch) continue;
    const versionName = decodeHtmlEntities(versionBlockMatch[1].trim());
    const versionCode = parseInt(versionBlockMatch[2], 10) || 1;
    const dlMatch = chunk.match(
      /<p class="package-version-download">[\s\S]*?<a href="(https:\/\/[^"]+\.apk)">[\s\S]*?<\/a>[\s\S]*?<\/b>\s*([0-9.,]+\s*(?:KiB|MiB|GiB|KB|MB|GB|B))/i
    );
    const fallbackDlMatch = !dlMatch ? chunk.match(/<p class="package-version-download">[\s\S]*?<a href="(https:\/\/[^"]+\.apk)">/i) : null;
    const rawDl = dlMatch?.[1] || fallbackDlMatch?.[1] || "";
    const downloadUrl = normalizeFDroidAssetUrl(rawDl);
    if (!downloadUrl) continue;
    const sizeBytes = dlMatch?.[2] ? parseHumanSizeBytes(dlMatch[2]) : 0;
    const addedMatch = chunk.match(/Added on\s+([A-Za-z]+\s+\d+,\s+\d{4})/);
    const publishedDate = addedMatch?.[1] ? new Date(addedMatch[1]) : /* @__PURE__ */ new Date();
    const publishedAt = Number.isNaN(publishedDate.getTime()) ? (/* @__PURE__ */ new Date()).toISOString() : publishedDate.toISOString();
    const architectures = [...chunk.matchAll(/<code class="package-nativecode">([^<]+)<\/code>/g)].map(
      (m) => m[1].trim()
    );
    const androidReqMatch = chunk.match(/requires Android\s+([0-9.]+)/i);
    const minSdk = androidReqMatch?.[1] ? androidVersionToSdk(androidReqMatch[1]) : 24;
    const chunkWhatsNewMatch = chunk.match(
      /<div class="package-whats-new"[^>]*>[\s\S]*?<div dir="auto">([\s\S]*?)<\/div>/
    );
    const whatsNewRaw = chunkWhatsNewMatch?.[1] || (releases.length === 0 ? whatsNewTopMatch?.[1] || "" : "");
    const fileName = downloadUrl.split("/").pop() || `${packageName}_${versionCode}.apk`;
    releases.push({
      versionName,
      versionCode,
      publishedAt,
      fileName,
      downloadUrl,
      sizeBytes,
      apkFileSha256: "",
      architectures: architectures.length > 0 ? architectures : ["universal"],
      minSdk,
      whatsNew: htmlToPlainText(whatsNewRaw)
    });
    if (releases.length >= 6) break;
  }
  return {
    packageName,
    name: htmlToPlainText(nameMatch?.[1] || "") || packageName,
    summary: htmlToPlainText(summaryMatch?.[1] || "") || "Open-source Android application on F-Droid",
    description: htmlToPlainText(descMatch?.[1] || "") || "",
    iconUrl: normalizeFDroidAssetUrl(iconMatch?.[1] || ""),
    fdroidUrl: `https://f-droid.org/en/packages/${packageName}/`,
    authorName: htmlToPlainText(authorMatch?.[1] || "") || "F-Droid Contributor",
    licenseName: htmlToPlainText(licenseMatch?.[1] || "") || "Open Source",
    websiteUrl: websiteMatch?.[1] && /^https?:\/\//i.test(websiteMatch[1]) ? websiteMatch[1].trim() : "",
    sourceCodeUrl: sourceMatch?.[1] && /^https?:\/\//i.test(sourceMatch[1]) ? sourceMatch[1].trim() : "",
    screenshots,
    suggestedVersionCode: Number(apiMeta?.suggestedVersionCode || releases[0]?.versionCode || 0),
    releases
  };
}
async function getFeaturedFDroidApps() {
  const cached = searchCache.get("__featured__");
  if (cached && cached.expiresAt > Date.now()) {
    return cached.value;
  }
  const details = await Promise.all(
    CURATED_FDROID_PACKAGES.map(async (item) => {
      try {
        const detail = await fetchFDroidPackageDetail(item.packageName, false);
        return {
          packageName: detail.packageName,
          name: detail.name || item.name,
          summary: detail.summary || item.summary,
          iconUrl: detail.iconUrl,
          fdroidUrl: detail.fdroidUrl
        };
      } catch {
        return {
          packageName: item.packageName,
          name: item.name,
          summary: item.summary,
          iconUrl: "",
          fdroidUrl: `https://f-droid.org/en/packages/${item.packageName}/`
        };
      }
    })
  );
  searchCache.set("__featured__", { expiresAt: Date.now() + CACHE_TTL_MS, value: details });
  return details;
}
async function searchFDroidApps(rawQuery) {
  const query = String(rawQuery || "").trim();
  if (!query) {
    return browseFDroidApps();
  }
  const cacheKey = query.toLowerCase();
  const cached = searchCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.value;
  }
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 9e3);
  try {
    const url = `https://search.f-droid.org/api/search_apps?q=${encodeURIComponent(query)}`;
    const response = await fetch(url, {
      headers: {
        "User-Agent": "APKHub-FDroidCatalog/1.0",
        Accept: "application/json"
      },
      signal: controller.signal
    });
    if (!response.ok) {
      throw new FDroidApiError(`F-Droid search returned HTTP ${response.status}.`, 502);
    }
    const json = await response.json();
    const parsed = parseFDroidSearchResponse(json);
    searchCache.set(cacheKey, { expiresAt: Date.now() + CACHE_TTL_MS, value: parsed });
    return parsed;
  } catch (err) {
    if (err instanceof FDroidApiError) throw err;
    throw new FDroidApiError("Unable to reach F-Droid search catalog right now.", 502);
  } finally {
    clearTimeout(timeout);
  }
}
async function browseFDroidApps(categorySlug) {
  const cleanCat = String(categorySlug || "").trim().toLowerCase();
  const cacheKey = cleanCat || "__all__";
  const cached = browseCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.value;
  }
  const mappedCat = cleanCat ? APKHUB_CATEGORY_TO_FDROID_SLUGS[cleanCat] : void 0;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 1e4);
  try {
    const merged = [];
    const seen = /* @__PURE__ */ new Set();
    const addItems = (list) => {
      for (const item of list) {
        if (seen.has(item.packageName)) continue;
        seen.add(item.packageName);
        merged.push(item);
      }
    };
    if (mappedCat) {
      const matchingCurated = CURATED_FDROID_PACKAGES.filter((c) => c.categorySlug === cleanCat);
      if (matchingCurated.length > 0) {
        const featured = await getFeaturedFDroidApps().catch(() => []);
        const curatedMap = new Map(featured.map((f) => [f.packageName, f]));
        addItems(
          matchingCurated.map((c) => curatedMap.get(c.packageName)).filter((x) => Boolean(x)).map((x) => ({ ...x, categoryName: mappedCat.categoryName }))
        );
      }
      const pageResults = await Promise.all(
        mappedCat.slugs.slice(0, 2).map(async (fdSlug) => {
          const res = await fetch(`https://f-droid.org/en/categories/${encodeURIComponent(fdSlug)}/`, {
            headers: { "User-Agent": "APKHub-FDroidCatalog/1.0", Accept: "text/html" },
            signal: controller.signal
          }).catch(() => null);
          if (!res || !res.ok) return [];
          const html = await res.text();
          return parseFDroidDirectoryHtml(html, mappedCat.categoryName);
        })
      );
      for (const list of pageResults) addItems(list);
    } else if (!cleanCat) {
      const [featured, dirRes] = await Promise.all([
        getFeaturedFDroidApps().catch(() => []),
        fetch("https://f-droid.org/en/packages/", {
          headers: { "User-Agent": "APKHub-FDroidCatalog/1.0", Accept: "text/html" },
          signal: controller.signal
        }).catch(() => null)
      ]);
      addItems(featured);
      if (dirRes && dirRes.ok) {
        const html = await dirRes.text();
        addItems(parseFDroidDirectoryHtml(html, "Open Source"));
      }
    }
    browseCache.set(cacheKey, { expiresAt: Date.now() + CACHE_TTL_MS, value: merged });
    return merged;
  } catch (err) {
    if (err instanceof FDroidApiError) throw err;
    throw new FDroidApiError("Unable to load F-Droid directory right now.", 502);
  } finally {
    clearTimeout(timeout);
  }
}
async function fetchFDroidPackageDetail(rawPackageName, verifySha = false) {
  const packageName = String(rawPackageName || "").trim();
  if (!isValidFDroidPackageName(packageName)) {
    throw new FDroidApiError("Invalid Android package name.", 400);
  }
  const cached = packageCache.get(packageName);
  let detail = cached && cached.expiresAt > Date.now() ? cached.value : null;
  if (!detail) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 1e4);
    try {
      const pageUrl = `https://f-droid.org/en/packages/${encodeURIComponent(packageName)}/`;
      const apiUrl = `https://f-droid.org/api/v1/packages/${encodeURIComponent(packageName)}`;
      const [pageRes, apiRes] = await Promise.all([
        fetch(pageUrl, {
          headers: { "User-Agent": "APKHub-FDroidCatalog/1.0", Accept: "text/html" },
          signal: controller.signal
        }),
        fetch(apiUrl, {
          headers: { "User-Agent": "APKHub-FDroidCatalog/1.0", Accept: "application/json" },
          signal: controller.signal
        }).catch(() => null)
      ]);
      if (pageRes.status === 404) {
        throw new FDroidApiError(`F-Droid package "${packageName}" was not found.`, 404);
      }
      if (!pageRes.ok) {
        throw new FDroidApiError(`F-Droid returned HTTP ${pageRes.status} for ${packageName}.`, 502);
      }
      const html = await pageRes.text();
      const apiMeta = apiRes && apiRes.ok ? await apiRes.json() : null;
      detail = parseFDroidPackageHtml(packageName, html, apiMeta);
      packageCache.set(packageName, { expiresAt: Date.now() + CACHE_TTL_MS, value: detail });
    } catch (err) {
      if (err instanceof FDroidApiError) throw err;
      throw new FDroidApiError("Unable to load package details from F-Droid.", 502);
    } finally {
      clearTimeout(timeout);
    }
  }
  if (verifySha && detail.releases.length > 0) {
    const latest = detail.releases[0];
    if (!latest.apkFileSha256 && latest.sizeBytes <= 48 * 1024 * 1024) {
      const sha = await computeRemoteApkSha256(latest.downloadUrl, latest.sizeBytes || 0, void 0, 9e3);
      if (sha) {
        latest.apkFileSha256 = sha;
      }
    }
  }
  return detail;
}

// src/server/routes/fdroidRoutes.ts
var { Router: Router3 } = express3;
var fdroidRoutes = Router3();
var fdroidRateLimiter = createRateLimiter({
  windowMs: 60 * 1e3,
  maxRequests: 60,
  keyPrefix: "fdroid-catalog"
});
fdroidRoutes.get("/featured", fdroidRateLimiter, async (_req, res) => {
  try {
    const apps = await getFeaturedFDroidApps();
    return res.json({ apps });
  } catch (error) {
    if (error instanceof FDroidApiError) {
      return res.status(error.statusCode).json({ error: error.message });
    }
    console.error("GET /api/fdroid/featured error:", error);
    return res.status(500).json({ error: "Unable to load featured F-Droid apps." });
  }
});
fdroidRoutes.get("/browse", fdroidRateLimiter, async (req, res) => {
  try {
    const category = typeof req.query.category === "string" ? req.query.category.slice(0, 64) : "";
    const apps = await browseFDroidApps(category);
    return res.json({ apps, category: category.trim() });
  } catch (error) {
    if (error instanceof FDroidApiError) {
      return res.status(error.statusCode).json({ error: error.message });
    }
    console.error("GET /api/fdroid/browse error:", error);
    return res.status(500).json({ error: "Unable to browse F-Droid catalog." });
  }
});
fdroidRoutes.get("/search", fdroidRateLimiter, async (req, res) => {
  try {
    const q = typeof req.query.q === "string" ? req.query.q.slice(0, 120) : "";
    const apps = await searchFDroidApps(q);
    return res.json({ apps, query: q.trim() });
  } catch (error) {
    if (error instanceof FDroidApiError) {
      return res.status(error.statusCode).json({ error: error.message });
    }
    console.error("GET /api/fdroid/search error:", error);
    return res.status(500).json({ error: "Unable to search F-Droid catalog." });
  }
});
fdroidRoutes.get("/package/:packageName", fdroidRateLimiter, async (req, res) => {
  try {
    const rawPkg = typeof req.params.packageName === "string" ? req.params.packageName : "";
    if (!isValidFDroidPackageName(rawPkg)) {
      return res.status(400).json({ error: "Invalid Android package identifier." });
    }
    const verifySha = req.query.verifySha === "1" || req.query.verifySha === "true";
    const pkg = await fetchFDroidPackageDetail(rawPkg, verifySha);
    return res.json({ package: pkg });
  } catch (error) {
    if (error instanceof FDroidApiError) {
      return res.status(error.statusCode).json({ error: error.message });
    }
    console.error("GET /api/fdroid/package/:packageName error:", error);
    return res.status(500).json({ error: "Unable to load package metadata from F-Droid." });
  }
});

// src/server/routes/webhookRoutes.ts
import express4 from "express";
var { Router: Router4 } = express4;
var webhookRoutes = Router4();
var SUPPORTED_RELEASE_ACTIONS = /* @__PURE__ */ new Set([
  "published",
  "edited",
  "deleted",
  "prereleased",
  "released"
]);
webhookRoutes.post("/github", (req, res) => {
  try {
    const rawBody = Buffer.isBuffer(req.body) ? req.body : Buffer.from(JSON.stringify(req.body || {}));
    const eventType = String(req.headers["x-github-event"] || "");
    const signature = typeof req.headers["x-hub-signature-256"] === "string" ? req.headers["x-hub-signature-256"] : void 0;
    if (!eventType || !signature) {
      return res.status(401).json({ error: "Missing GitHub event or signature header." });
    }
    const platformSecret = process.env.GITHUB_WEBHOOK_SECRET?.trim() || "";
    if (!platformSecret) {
      return res.status(503).json({
        error: "GITHUB_WEBHOOK_SECRET is not configured. Use Sync GitHub Releases in the Developer Console."
      });
    }
    if (!verifyGitHubWebhookSignature(rawBody, signature, platformSecret)) {
      return res.status(401).json({ error: "Invalid GitHub webhook signature." });
    }
    let payload;
    try {
      payload = JSON.parse(rawBody.toString("utf8"));
    } catch {
      return res.status(400).json({ error: "Invalid JSON webhook payload." });
    }
    if (eventType === "ping") {
      return res.json({ ok: true, event: "ping" });
    }
    if (eventType !== "release" || !payload.action || !SUPPORTED_RELEASE_ACTIONS.has(payload.action)) {
      return res.json({ ok: true, ignored: true, event: eventType, action: payload.action || null });
    }
    return res.json({
      ok: true,
      acknowledged: true,
      event: eventType,
      action: payload.action,
      repository: payload.repository?.full_name || "",
      tagName: payload.release?.tag_name || ""
    });
  } catch (error) {
    console.error("GitHub webhook error:", error);
    return res.status(500).json({ error: "Webhook processing failed." });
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
  const app2 = express5();
  app2.set("trust proxy", 1);
  app2.use("/api/webhooks", express5.raw({ type: "application/json", limit: "2mb" }), webhookRoutes);
  app2.use(express5.json({ limit: "2mb" }));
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
      storage: "firestore",
      githubOAuthConfigured: Boolean(process.env.GITHUB_CLIENT_ID && process.env.GITHUB_CLIENT_SECRET)
    });
  });
  app2.get(["/auth/github/callback", "/auth/github/callback/"], handleGitHubOAuthCallback);
  app2.use("/api/auth", authRoutes);
  app2.use("/api/github", githubRoutes);
  app2.use("/api/fdroid", fdroidRoutes);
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
  app2.get("/sitemap.xml", (_req, res) => {
    const baseUrl = getAppBaseUrl2();
    const urls = [
      `<url><loc>${baseUrl}/</loc></url>`,
      `<url><loc>${baseUrl}/explore</loc></url>`,
      `<url><loc>${baseUrl}/install-guide</loc></url>`
    ];
    res.type("application/xml").send(
      `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.join("\n")}
</urlset>`
    );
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
