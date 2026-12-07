import React, { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Github,
  ImagePlus,
  Loader2,
  Package,
  Search,
  ShieldCheck,
  Trash2,
  Upload,
} from 'lucide-react';
import { apiRequest } from '../../lib/api.ts';
import {
  createAppWithSyncedReleases,
  fetchCategories,
  type RepoPreviewInput,
  type SyncedReleaseInput,
} from '../../lib/firestoreStore.ts';
import { compressImageFileToDataUrl, isAllowedImageSrc } from '../../lib/imageUpload.ts';
import { formatBytes, formatDate, type Category } from '../../types/apkhub.ts';
import { useAuth } from '../auth/AuthContext.tsx';
import { AppIcon } from '../../components/AppVisuals.tsx';
import { SeoHead } from '../../components/SeoHead.tsx';
import { UnauthorizedState } from '../../components/StateViews.tsx';

const STEPS = [
  'Select GitHub Repository',
  'Select Releases',
  'App Information',
  'Media',
  'Preview',
  'Publish',
];

export function AddAppScreen() {
  const { user, loading: authLoading, loginWithGoogle, loginWithGitHubPopup } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const autoInspectedRepoRef = useRef<string | null>(null);

  const [step, setStep] = useState(0);
  const [categories, setCategories] = useState<Category[]>([]);

  // Step 1: Repository selection
  const [userRepos, setUserRepos] = useState<RepoPreviewInput[]>([]);
  const [reposLoading, setReposLoading] = useState(false);
  const [repoInput, setRepoInput] = useState('');
  const [selectedRepo, setSelectedRepo] = useState<RepoPreviewInput | null>(null);
  const [detectedReleases, setDetectedReleases] = useState<SyncedReleaseInput[]>([]);
  const [selectedReleaseIds, setSelectedReleaseIds] = useState<number[]>([]);
  const [defaultReleaseId, setDefaultReleaseId] = useState<number | null>(null);
  const [inspecting, setInspecting] = useState(false);
  const [inspectError, setInspectError] = useState<string | null>(null);

  // Step 3: App Information
  const [name, setName] = useState('');
  const [packageName, setPackageName] = useState('');
  const [shortDescription, setShortDescription] = useState('');
  const [fullDescription, setFullDescription] = useState('');
  const [categoryId, setCategoryId] = useState<string>('');
  const [tagsInput, setTagsInput] = useState('Open Source, Material 3');
  const [websiteUrl, setWebsiteUrl] = useState('');
  const [privacyPolicyUrl, setPrivacyPolicyUrl] = useState('');
  const [supportUrl, setSupportUrl] = useState('');
  const [showRepoPublicly, setShowRepoPublicly] = useState(true);

  // Step 4: Media (supports both device upload & URL)
  const [iconUrl, setIconUrl] = useState('');
  const [screenshotUrls, setScreenshotUrls] = useState<Array<{ imageUrl: string; caption: string }>>([
    { imageUrl: '', caption: 'Home interface' },
  ]);
  const [mediaUploading, setMediaUploading] = useState(false);
  const [mediaError, setMediaError] = useState<string | null>(null);

  // Step 6: Publish
  const [publishMode, setPublishMode] = useState<'published' | 'draft'>('published');
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  useEffect(() => {
    fetchCategories()
      .then((cats) => {
        setCategories(cats);
        if (cats[0]) setCategoryId(cats[0].id);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (!user?.githubConnected) return;
    setReposLoading(true);
    apiRequest<{ repos: RepoPreviewInput[] }>('/api/github/repos')
      .then((res) => setUserRepos(res.repos))
      .catch(() => {})
      .finally(() => setReposLoading(false));
  }, [user?.githubConnected]);

  useEffect(() => {
    const prefillRepo = searchParams.get('repo')?.trim();
    if (
      prefillRepo &&
      user?.githubConnected &&
      autoInspectedRepoRef.current !== prefillRepo
    ) {
      autoInspectedRepoRef.current = prefillRepo;
      setRepoInput(prefillRepo);
      void handleInspectRepo(prefillRepo);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams, user?.githubConnected]);

  const handleInspectRepo = async (fullName: string) => {
    const cleaned = fullName.trim();
    if (!cleaned) return;
    setInspecting(true);
    setInspectError(null);
    try {
      const res = await apiRequest<{
        repository: RepoPreviewInput;
        releases: SyncedReleaseInput[];
      }>(`/api/github/inspect?fullName=${encodeURIComponent(cleaned)}`);

      setSelectedRepo(res.repository);
      setDetectedReleases(res.releases);

      const withApks = res.releases.filter((r) => !r.isDraft && r.apkAssets.length > 0);
      const initialSelected = (withApks.length > 0 ? withApks : res.releases).map(
        (r) => r.githubReleaseId
      );
      setSelectedReleaseIds(initialSelected);

      const suggestedDefault =
        withApks.find((r) => !r.isPrerelease) || withApks[0] || res.releases[0] || null;
      setDefaultReleaseId(suggestedDefault ? suggestedDefault.githubReleaseId : null);

      if (!name) {
        const pretty = res.repository.name
          .replace(/[-_]+/g, ' ')
          .replace(/\b\w/g, (c) => c.toUpperCase());
        setName(pretty);
      }
      if (!shortDescription && res.repository.description) {
        setShortDescription(res.repository.description);
      }
      if (!websiteUrl) {
        setWebsiteUrl(res.repository.htmlUrl);
      }
      setStep(1);
    } catch (err) {
      setInspectError(err instanceof Error ? err.message : 'Unable to inspect repository.');
    } finally {
      setInspecting(false);
    }
  };

  const toggleReleaseSelection = (releaseId: number, hasApks: boolean) => {
    setSelectedReleaseIds((prev) => {
      const exists = prev.includes(releaseId);
      const next = exists ? prev.filter((id) => id !== releaseId) : [...prev, releaseId];
      if (exists && defaultReleaseId === releaseId) {
        const replacement = detectedReleases.find(
          (r) => next.includes(r.githubReleaseId) && r.apkAssets.length > 0
        );
        setDefaultReleaseId(replacement ? replacement.githubReleaseId : null);
      } else if (!exists && hasApks && defaultReleaseId === null) {
        setDefaultReleaseId(releaseId);
      }
      return next;
    });
  };

  const handleIconFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setMediaError(null);
    setMediaUploading(true);
    try {
      const dataUrl = await compressImageFileToDataUrl(file, {
        maxWidth: 192,
        maxHeight: 192,
        maxChars: 22000,
      });
      setIconUrl(dataUrl);
    } catch (err) {
      setMediaError(err instanceof Error ? err.message : 'Failed to process app icon image.');
    } finally {
      setMediaUploading(false);
    }
  };

  const handleScreenshotsFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    if (files.length === 0) return;

    setMediaError(null);
    setMediaUploading(true);
    try {
      const existingPopulated = screenshotUrls.filter((s) => s.imageUrl.trim());
      const remainingSlots = Math.max(0, 6 - existingPopulated.length);
      if (remainingSlots === 0) {
        setMediaError('Maximum 6 screenshots allowed. Remove one to upload another.');
        return;
      }

      const toProcess = files.slice(0, remainingSlots);
      const uploaded: Array<{ imageUrl: string; caption: string }> = [];
      for (const file of toProcess) {
        const dataUrl = await compressImageFileToDataUrl(file, {
          maxWidth: 540,
          maxHeight: 960,
          maxChars: 110000,
        });
        const cleanName = file.name.replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' ').slice(0, 60);
        uploaded.push({ imageUrl: dataUrl, caption: cleanName || 'App screen' });
      }

      setScreenshotUrls([...existingPopulated, ...uploaded]);
    } catch (err) {
      setMediaError(err instanceof Error ? err.message : 'Failed to process screenshot image.');
    } finally {
      setMediaUploading(false);
    }
  };

  const handlePublish = async () => {
    if (!selectedRepo) return;
    if (!user?.firebaseSignedIn) {
      setSubmitError('Please sign in with your Google account below to save this app listing in Firestore.');
      return;
    }

    setSubmitting(true);
    setSubmitError(null);
    try {
      const parsedTags = tagsInput
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean);

      const validScreenshots = screenshotUrls
        .filter((s) => isAllowedImageSrc(s.imageUrl))
        .map((s) => ({
          imageUrl: s.imageUrl.trim(),
          caption: s.caption.trim(),
        }));

      const syncPreview = await apiRequest<{
        repository: RepoPreviewInput;
        releases: SyncedReleaseInput[];
      }>('/api/github/sync-preview', {
        method: 'POST',
        body: JSON.stringify({ fullName: selectedRepo.fullName }),
      });

      const chosenCategory = categories.find((c) => c.id === categoryId) || categories[0] || null;

      const created = await createAppWithSyncedReleases({
        ownerUid: user.uid,
        repository: syncPreview.repository,
        releases: syncPreview.releases,
        selectedReleaseIds,
        defaultReleaseId,
        name,
        packageName,
        shortDescription,
        fullDescription: fullDescription || shortDescription,
        category: chosenCategory,
        tags: parsedTags,
        websiteUrl,
        privacyPolicyUrl,
        supportUrl,
        iconUrl,
        screenshots: validScreenshots,
        showRepoPublicly,
        publish: publishMode === 'published',
      });

      navigate(`/dashboard/apps/${created.id}/releases`);
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : 'Failed to publish application.');
    } finally {
      setSubmitting(false);
    }
  };

  if (authLoading) return null;
  if (!user) {
    return (
      <UnauthorizedState
        title="Sign in to Publish an App"
        description="Sign in with Google and connect GitHub to verify repository ownership and publish Android APK releases."
      />
    );
  }

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 py-8 sm:py-10 space-y-6">
      <SeoHead
        title="Add New App — APKHub Developer Console"
        description="Verify GitHub repository ownership, select APK releases, and publish your Android app on APKHub."
        canonicalPath="/dashboard/apps/new"
      />

      <Link
        to="/dashboard"
        className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-900"
      >
        <ArrowLeft className="w-4 h-4" />
        Back to Dashboard
      </Link>

      <div>
        <h1 className="font-display text-2xl sm:text-3xl font-bold text-slate-900">
          Publish an Android App
        </h1>
        <p className="text-sm text-slate-600 mt-1">
          Step {step + 1} of {STEPS.length}: {STEPS[step]}
        </p>
      </div>

      <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
        {STEPS.map((label, idx) => (
          <button
            key={label}
            type="button"
            disabled={idx > step && !selectedRepo}
            onClick={() => {
              if (idx <= step || selectedRepo) setStep(idx);
            }}
            className={`text-left px-3 py-2 rounded-xl border text-xs transition-colors ${
              idx === step
                ? 'border-slate-900 bg-slate-900 text-white font-semibold'
                : idx < step
                  ? 'border-emerald-200 bg-emerald-50/70 text-emerald-900 font-medium'
                  : 'border-slate-200 bg-white text-slate-400'
            }`}
          >
            <div className="font-mono text-[10px]">0{idx + 1}</div>
            <div className="truncate">{label}</div>
          </button>
        ))}
      </div>

      <div className="rounded-2xl border border-slate-200 bg-white p-6 sm:p-8 space-y-6">
        {step === 0 && (
          <div className="space-y-6">
            <div>
              <h2 className="font-display text-lg font-bold text-slate-900">
                Select Your GitHub Repository
              </h2>
              <p className="text-sm text-slate-600 mt-1">
                Only repositories owned or maintained by your connected GitHub account can be published—third-party repository links are blocked automatically.
              </p>
            </div>

            {!user.githubConnected ? (
              <div className="rounded-xl border border-amber-200 bg-amber-50 p-5 space-y-3">
                <div className="flex items-center gap-2 text-sm font-semibold text-amber-950">
                  <ShieldCheck className="w-4 h-4 text-amber-700" />
                  Connect GitHub to Verify Repository Ownership
                </div>
                <p className="text-xs text-amber-900 leading-relaxed">
                  APKHub verifies directly with GitHub that you own or have maintainer push access before letting anyone publish releases from a repository.
                </p>
                <div className="flex flex-wrap items-center gap-2.5">
                  <button
                    type="button"
                    onClick={loginWithGitHubPopup}
                    className="px-4 py-2.5 rounded-xl bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 inline-flex items-center gap-2"
                  >
                    <Github className="w-4 h-4" />
                    Connect GitHub
                  </button>
                  <Link
                    to="/login"
                    className="px-4 py-2.5 rounded-xl border border-amber-300 bg-white text-xs font-semibold text-amber-950 hover:bg-amber-100/50"
                  >
                    Use Personal Access Token
                  </Link>
                </div>
              </div>
            ) : (
              <>
                <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 px-4 py-3 text-xs text-emerald-900 flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-emerald-700 shrink-0" />
                  <span>
                    Ownership checks active for <strong>@{user.githubLogin}</strong>. Repositories you do not own or maintain cannot be claimed.
                  </span>
                </div>

                <div className="flex flex-col sm:flex-row gap-3">
                  <div className="relative flex-1">
                    <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={repoInput}
                      onChange={(e) => setRepoInput(e.target.value)}
                      placeholder={`${user.githubLogin}/my-android-app`}
                      aria-label="GitHub repository path"
                      className="w-full h-11 pl-10 pr-4 rounded-xl border border-slate-300 text-sm font-mono"
                    />
                  </div>
                  <button
                    type="button"
                    disabled={inspecting || !repoInput.trim()}
                    onClick={() => handleInspectRepo(repoInput)}
                    className="h-11 px-5 rounded-xl bg-slate-900 text-white text-sm font-semibold hover:bg-slate-800 disabled:opacity-50 inline-flex items-center justify-center gap-2 whitespace-nowrap"
                  >
                    {inspecting && <Loader2 className="w-4 h-4 animate-spin" />}
                    Verify &amp; Fetch Releases
                  </button>
                </div>

                {inspectError && (
                  <div className="rounded-xl border border-red-200 bg-red-50 p-3.5 text-xs text-red-800">
                    {inspectError}
                  </div>
                )}

                {reposLoading && (
                  <div className="text-xs text-slate-500">Loading repositories owned or maintained by @{user.githubLogin}...</div>
                )}

                {userRepos.length > 0 && (
                  <div className="space-y-2">
                    <div className="text-xs font-medium text-slate-500">Your Owned &amp; Maintainer Repositories</div>
                    <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden max-h-80 overflow-y-auto">
                      {userRepos.map((r) => (
                        <button
                          key={r.id}
                          type="button"
                          onClick={() => handleInspectRepo(r.fullName)}
                          className="w-full text-left p-4 hover:bg-slate-50 flex items-center justify-between gap-4"
                        >
                          <div className="min-w-0">
                            <div className="font-mono font-semibold text-sm text-slate-900 truncate flex items-center gap-2">
                              <Github className="w-4 h-4 shrink-0" />
                              {r.fullName}
                            </div>
                            {r.description && (
                              <p className="text-xs text-slate-500 mt-0.5 truncate">{r.description}</p>
                            )}
                          </div>
                          <span className="text-xs font-semibold text-emerald-700 shrink-0">Select</span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
        )}

        {step === 1 && selectedRepo && (
          <div className="space-y-5">
            <div className="flex items-center justify-between gap-4">
              <div>
                <h2 className="font-display text-lg font-bold text-slate-900">
                  Choose Releases to Offer Users
                </h2>
                <p className="text-xs font-mono text-slate-500 mt-0.5">
                  {selectedRepo.fullName} · Verified ownership
                </p>
              </div>
              <button
                type="button"
                onClick={() => setStep(0)}
                className="text-xs font-medium text-slate-600 hover:text-slate-900"
              >
                Change repository
              </button>
            </div>

            <p className="text-xs text-slate-600">
              Select which GitHub releases visitors can download and pick the primary <strong>Default Download</strong> version. You can also change this anytime later in Release Management.
            </p>

            {detectedReleases.length === 0 ? (
              <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
                No published releases found on this repository yet. You can still create the listing and sync once you publish a release with an <code className="font-mono">.apk</code> asset.
              </div>
            ) : (
              <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden">
                {detectedReleases.map((rel) => {
                  const isSelected = selectedReleaseIds.includes(rel.githubReleaseId);
                  const isDefault = defaultReleaseId === rel.githubReleaseId;
                  const hasApks = rel.apkAssets.length > 0;
                  return (
                    <div
                      key={rel.githubReleaseId}
                      className={`p-4 space-y-2.5 ${isSelected ? 'bg-white' : 'bg-slate-50/70 opacity-75'}`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <label className="flex items-center gap-2.5 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={isSelected}
                            onChange={() => toggleReleaseSelection(rel.githubReleaseId, hasApks)}
                            className="w-4 h-4 rounded border-slate-300 text-emerald-700"
                          />
                          <span className="font-mono font-semibold text-sm text-slate-900">
                            {rel.tagName} · {rel.releaseName}
                          </span>
                          {rel.isPrerelease && (
                            <span className="text-[11px] font-medium text-amber-700">Pre-release</span>
                          )}
                        </label>

                        <div className="flex items-center gap-3">
                          {hasApks && isSelected && (
                            <button
                              type="button"
                              onClick={() => setDefaultReleaseId(rel.githubReleaseId)}
                              className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-colors ${
                                isDefault
                                  ? 'bg-emerald-700 text-white'
                                  : 'border border-slate-300 text-slate-700 hover:bg-slate-50'
                              }`}
                            >
                              {isDefault ? 'Default Download' : 'Set as Default'}
                            </button>
                          )}
                          <span className="text-xs text-slate-500">{formatDate(rel.publishedAt)}</span>
                        </div>
                      </div>

                      {!hasApks ? (
                        <p className="text-xs text-amber-700 pl-6">
                          This release does not contain a supported APK asset.
                        </p>
                      ) : (
                        <ul className="space-y-1 pl-6">
                          {rel.apkAssets.map((a) => (
                            <li
                              key={a.githubAssetId}
                              className="text-xs text-slate-700 flex items-center justify-between bg-slate-50 rounded-lg px-3 py-2"
                            >
                              <span className="font-mono truncate flex items-center gap-2">
                                <Package className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                                {a.fileName}
                              </span>
                              <span className="font-mono text-slate-500 shrink-0 ml-2">
                                {a.architecture} · {formatBytes(a.sizeBytes)}
                              </span>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => setStep(2)}
                className="px-5 py-2.5 rounded-xl bg-slate-900 text-white text-sm font-semibold hover:bg-slate-800 inline-flex items-center gap-2"
              >
                Continue to App Info
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}

        {step === 2 && (
          <div className="space-y-4">
            <h2 className="font-display text-lg font-bold text-slate-900">App Information</h2>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="app-name" className="block text-xs font-medium text-slate-700 mb-1">
                  App Name *
                </label>
                <input
                  id="app-name"
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="My Android Utility"
                  className="w-full h-11 px-3.5 rounded-xl border border-slate-300 text-sm"
                  required
                />
              </div>
              <div>
                <label htmlFor="app-pkg" className="block text-xs font-medium text-slate-700 mb-1">
                  Android Package Name (optional)
                </label>
                <input
                  id="app-pkg"
                  type="text"
                  value={packageName}
                  onChange={(e) => setPackageName(e.target.value)}
                  placeholder="com.example.myapp (optional)"
                  className="w-full h-11 px-3.5 rounded-xl border border-slate-300 text-sm font-mono"
                />
              </div>
            </div>

            <div>
              <label htmlFor="app-short" className="block text-xs font-medium text-slate-700 mb-1">
                Short Description * (min 8 characters)
              </label>
              <input
                id="app-short"
                type="text"
                value={shortDescription}
                onChange={(e) => setShortDescription(e.target.value)}
                placeholder="One-line summary shown in search cards"
                className="w-full h-11 px-3.5 rounded-xl border border-slate-300 text-sm"
                required
              />
            </div>

            <div>
              <label htmlFor="app-full" className="block text-xs font-medium text-slate-700 mb-1">
                Full Description
              </label>
              <textarea
                id="app-full"
                rows={4}
                value={fullDescription}
                onChange={(e) => setFullDescription(e.target.value)}
                placeholder="Explain features, required permissions, and build transparency..."
                className="w-full p-3 rounded-xl border border-slate-300 text-sm"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="app-category" className="block text-xs font-medium text-slate-700 mb-1">
                  Category
                </label>
                <select
                  id="app-category"
                  value={categoryId}
                  onChange={(e) => setCategoryId(e.target.value)}
                  className="w-full h-11 px-3 rounded-xl border border-slate-300 text-sm bg-white"
                >
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="app-tags" className="block text-xs font-medium text-slate-700 mb-1">
                  Tags (comma-separated)
                </label>
                <input
                  id="app-tags"
                  type="text"
                  value={tagsInput}
                  onChange={(e) => setTagsInput(e.target.value)}
                  className="w-full h-11 px-3.5 rounded-xl border border-slate-300 text-sm"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label htmlFor="app-website" className="block text-xs font-medium text-slate-700 mb-1">
                  Website URL
                </label>
                <input
                  id="app-website"
                  type="url"
                  value={websiteUrl}
                  onChange={(e) => setWebsiteUrl(e.target.value)}
                  className="w-full h-11 px-3.5 rounded-xl border border-slate-300 text-sm"
                />
              </div>
              <div>
                <label htmlFor="app-privacy" className="block text-xs font-medium text-slate-700 mb-1">
                  Privacy Policy URL
                </label>
                <input
                  id="app-privacy"
                  type="url"
                  value={privacyPolicyUrl}
                  onChange={(e) => setPrivacyPolicyUrl(e.target.value)}
                  className="w-full h-11 px-3.5 rounded-xl border border-slate-300 text-sm"
                />
              </div>
              <div>
                <label htmlFor="app-support" className="block text-xs font-medium text-slate-700 mb-1">
                  Support URL
                </label>
                <input
                  id="app-support"
                  type="url"
                  value={supportUrl}
                  onChange={(e) => setSupportUrl(e.target.value)}
                  className="w-full h-11 px-3.5 rounded-xl border border-slate-300 text-sm"
                />
              </div>
            </div>

            <label className="flex items-start gap-3 rounded-xl border border-slate-200 bg-slate-50/70 p-4 cursor-pointer">
              <input
                type="checkbox"
                checked={showRepoPublicly}
                onChange={(e) => {
                  const next = e.target.checked;
                  setShowRepoPublicly(next);
                  if (!next && selectedRepo && websiteUrl === selectedRepo.htmlUrl) {
                    setWebsiteUrl('');
                  }
                }}
                className="mt-0.5 w-4 h-4 rounded border-slate-300 text-emerald-700"
              />
              <span className="text-xs leading-relaxed">
                <span className="block font-semibold text-slate-900">
                  Show GitHub repository publicly on app page
                </span>
                <span className="text-slate-500">
                  Turn this OFF if you want your repository hidden from users—visitors will only see your app info and download the APK.
                </span>
              </span>
            </label>

            <div className="flex justify-between pt-2">
              <button
                type="button"
                onClick={() => setStep(1)}
                className="px-4 py-2.5 rounded-xl border border-slate-300 text-sm font-medium text-slate-700"
              >
                Back
              </button>
              <button
                type="button"
                disabled={!name.trim() || shortDescription.trim().length < 8}
                onClick={() => setStep(3)}
                className="px-5 py-2.5 rounded-xl bg-slate-900 text-white text-sm font-semibold hover:bg-slate-800 disabled:opacity-50"
              >
                Continue to Media
              </button>
            </div>
          </div>
        )}

        {step === 3 && (
          <div className="space-y-6">
            <div>
              <h2 className="font-display text-lg font-bold text-slate-900">App Icon &amp; Screenshots</h2>
              <p className="text-xs text-slate-600 mt-1">
                Upload images straight from your device (PNG, JPG, WebP) or paste image URLs.
              </p>
            </div>

            {mediaError && (
              <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-800">
                {mediaError}
              </div>
            )}

            <div className="space-y-3 rounded-xl border border-slate-200 p-4 bg-slate-50/50">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <AppIcon name={name || 'App'} iconUrl={iconUrl} size="md" />
                  <div>
                    <div className="text-xs font-semibold text-slate-900">App Icon (optional)</div>
                    <div className="text-[11px] text-slate-500">
                      Upload from your device or paste an image link below.
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <label className="cursor-pointer px-3.5 py-2 rounded-xl bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 inline-flex items-center gap-1.5">
                    <Upload className="w-3.5 h-3.5" />
                    {mediaUploading ? 'Processing...' : 'Upload Icon'}
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      onChange={handleIconFileUpload}
                      className="sr-only"
                    />
                  </label>
                  {iconUrl && (
                    <button
                      type="button"
                      onClick={() => setIconUrl('')}
                      className="px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50"
                    >
                      Remove
                    </button>
                  )}
                </div>
              </div>

              {!iconUrl.startsWith('data:') ? (
                <input
                  id="app-icon-url"
                  type="url"
                  value={iconUrl}
                  onChange={(e) => setIconUrl(e.target.value)}
                  placeholder="Or paste App Icon URL (https://...)"
                  aria-label="App Icon URL"
                  className="w-full h-10 px-3.5 rounded-xl border border-slate-300 bg-white text-xs"
                />
              ) : (
                <div className="text-[11px] font-medium text-emerald-700">
                  Device icon ready ({Math.round(iconUrl.length / 1024)} KB optimized WebP/JPEG).
                </div>
              )}
            </div>

            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-semibold text-slate-900">Screenshots (up to 6)</span>
                <div className="flex items-center gap-3">
                  <label className="cursor-pointer px-3 py-1.5 rounded-lg bg-emerald-700 text-white text-xs font-semibold hover:bg-emerald-800 inline-flex items-center gap-1.5">
                    <ImagePlus className="w-3.5 h-3.5" />
                    Upload from device
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      multiple
                      onChange={handleScreenshotsFileUpload}
                      className="sr-only"
                    />
                  </label>
                  {screenshotUrls.length < 6 && (
                    <button
                      type="button"
                      onClick={() =>
                        setScreenshotUrls((prev) => [...prev, { imageUrl: '', caption: '' }])
                      }
                      className="text-xs font-semibold text-slate-700 hover:text-slate-900"
                    >
                      + Add URL row
                    </button>
                  )}
                </div>
              </div>

              <div className="space-y-3">
                {screenshotUrls.map((shot, idx) => {
                  const isData = shot.imageUrl.startsWith('data:');
                  return (
                    <div
                      key={idx}
                      className="rounded-xl border border-slate-200 p-3 flex flex-col sm:flex-row sm:items-center gap-3 bg-white"
                    >
                      {isAllowedImageSrc(shot.imageUrl) && (
                        <img
                          src={shot.imageUrl}
                          alt={shot.caption || `Screenshot ${idx + 1}`}
                          className="w-12 h-16 rounded-lg object-cover border border-slate-200 shrink-0 bg-slate-100"
                        />
                      )}
                      <div className="flex-1 grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        {isData ? (
                          <div className="h-10 px-3 rounded-xl border border-emerald-200 bg-emerald-50/70 text-xs text-emerald-900 flex items-center justify-between">
                            <span>Uploaded from device</span>
                            <span className="font-mono text-[11px]">
                              {Math.round(shot.imageUrl.length / 1024)} KB
                            </span>
                          </div>
                        ) : (
                          <input
                            type="url"
                            value={shot.imageUrl}
                            onChange={(e) =>
                              setScreenshotUrls((prev) =>
                                prev.map((s, i) => (i === idx ? { ...s, imageUrl: e.target.value } : s))
                              )
                            }
                            placeholder="Screenshot image URL (optional)"
                            className="h-10 px-3 rounded-xl border border-slate-300 text-xs"
                          />
                        )}
                        <input
                          type="text"
                          value={shot.caption}
                          onChange={(e) =>
                            setScreenshotUrls((prev) =>
                              prev.map((s, i) => (i === idx ? { ...s, caption: e.target.value } : s))
                            )
                          }
                          placeholder="Screen caption"
                          className="h-10 px-3 rounded-xl border border-slate-300 text-xs"
                        />
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          setScreenshotUrls((prev) =>
                            prev.length <= 1 ? [{ imageUrl: '', caption: '' }] : prev.filter((_, i) => i !== idx)
                          )
                        }
                        aria-label="Remove screenshot"
                        className="p-2 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 self-end sm:self-center"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="flex justify-between pt-2">
              <button
                type="button"
                onClick={() => setStep(2)}
                className="px-4 py-2.5 rounded-xl border border-slate-300 text-sm font-medium text-slate-700"
              >
                Back
              </button>
              <button
                type="button"
                disabled={mediaUploading}
                onClick={() => setStep(4)}
                className="px-5 py-2.5 rounded-xl bg-slate-900 text-white text-sm font-semibold hover:bg-slate-800 disabled:opacity-50"
              >
                Preview Listing
              </button>
            </div>
          </div>
        )}

        {step === 4 && (
          <div className="space-y-6">
            <h2 className="font-display text-lg font-bold text-slate-900">Listing Preview</h2>
            <div className="rounded-2xl border border-slate-200 p-6 bg-slate-50 space-y-4">
              <div className="flex items-start gap-4">
                <AppIcon name={name || 'App'} iconUrl={iconUrl} size="lg" />
                <div>
                  <h3 className="font-display text-xl font-bold text-slate-900">{name}</h3>
                  <p className="text-sm text-slate-600 mt-1">{shortDescription}</p>
                  <div className="text-xs font-mono text-slate-500 mt-2">
                    {packageName.trim() ? `${packageName.trim()}` : ''}
                    {packageName.trim() && showRepoPublicly && selectedRepo?.fullName ? ' · ' : ''}
                    {showRepoPublicly ? selectedRepo?.fullName : 'GitHub repository hidden from public users'}
                  </div>
                </div>
              </div>
              <p className="text-sm text-slate-700 whitespace-pre-line">
                {fullDescription || shortDescription}
              </p>
              {screenshotUrls.some((s) => isAllowedImageSrc(s.imageUrl)) && (
                <div className="flex gap-3 overflow-x-auto pt-2">
                  {screenshotUrls
                    .filter((s) => isAllowedImageSrc(s.imageUrl))
                    .map((s, i) => (
                      <img
                        key={i}
                        src={s.imageUrl}
                        alt={s.caption || `Preview ${i + 1}`}
                        className="w-24 h-40 rounded-xl object-cover border border-slate-200 bg-white shrink-0"
                      />
                    ))}
                </div>
              )}
            </div>

            <div className="flex justify-between">
              <button
                type="button"
                onClick={() => setStep(3)}
                className="px-4 py-2.5 rounded-xl border border-slate-300 text-sm font-medium text-slate-700"
              >
                Back
              </button>
              <button
                type="button"
                onClick={() => setStep(5)}
                className="px-5 py-2.5 rounded-xl bg-slate-900 text-white text-sm font-semibold hover:bg-slate-800"
              >
                Proceed to Publish
              </button>
            </div>
          </div>
        )}

        {step === 5 && (
          <div className="space-y-5">
            <h2 className="font-display text-lg font-bold text-slate-900">Publish Application</h2>
            <p className="text-sm text-slate-600">
              APKHub will index your selected GitHub releases ({selectedReleaseIds.length} enabled) and calculate SHA-256 checksums without storing APK binaries on our servers.
            </p>

            {!user.firebaseSignedIn && (
              <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 space-y-2">
                <div className="text-xs font-semibold text-amber-950">
                  Google Developer Verification Required to Save
                </div>
                <p className="text-xs text-amber-900">
                  Sign in with Google now (your entered app details will stay intact) so Firestore can store this app under your developer UID.
                </p>
                <button
                  type="button"
                  onClick={() => void loginWithGoogle()}
                  className="px-4 py-2 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800"
                >
                  Sign in with Google
                </button>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => setPublishMode('published')}
                className={`text-left rounded-xl border p-4 ${
                  publishMode === 'published'
                    ? 'border-emerald-600 bg-emerald-50/40'
                    : 'border-slate-200'
                }`}
              >
                <div className="font-semibold text-sm text-slate-900 flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-700" />
                  Publish Immediately
                </div>
                <p className="text-xs text-slate-500 mt-1">Visible in public search and catalog right away.</p>
              </button>
              <button
                type="button"
                onClick={() => setPublishMode('draft')}
                className={`text-left rounded-xl border p-4 ${
                  publishMode === 'draft'
                    ? 'border-slate-900 bg-slate-50'
                    : 'border-slate-200'
                }`}
              >
                <div className="font-semibold text-sm text-slate-900">Save as Draft</div>
                <p className="text-xs text-slate-500 mt-1">Keep private until you finish testing release sync.</p>
              </button>
            </div>

            {submitError && (
              <div className="rounded-xl border border-red-200 bg-red-50 p-3.5 text-xs text-red-800">
                {submitError}
              </div>
            )}

            <div className="flex justify-between pt-2">
              <button
                type="button"
                onClick={() => setStep(4)}
                className="px-4 py-2.5 rounded-xl border border-slate-300 text-sm font-medium text-slate-700"
              >
                Back
              </button>
              <button
                type="button"
                disabled={submitting || !user.firebaseSignedIn}
                onClick={handlePublish}
                className="px-6 py-3 rounded-xl bg-emerald-700 text-white text-sm font-semibold hover:bg-emerald-800 disabled:opacity-50 inline-flex items-center gap-2"
              >
                {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
                {submitting ? 'Syncing Releases & Creating App...' : 'Create Listing & Sync Releases'}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
