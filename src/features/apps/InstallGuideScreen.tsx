import { Link } from 'react-router-dom';
import { CheckCircle2, FileCheck2, ShieldCheck, Smartphone } from 'lucide-react';
import { SeoHead } from '../../components/SeoHead.tsx';

export function InstallGuideScreen() {
  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 py-10 space-y-8">
      <SeoHead
        title="Android APK Installation & SHA-256 Guide — APKHub"
        description="Learn how to install GitHub-hosted Android APKs using Android's standard package installer while keeping Google Play Protect active."
        canonicalPath="/install-guide"
      />

      <div>
        <h1 className="font-display text-3xl font-bold text-slate-900">
          Installing Android APKs Safely
        </h1>
        <p className="text-base text-slate-600 mt-2 leading-relaxed">
          APKHub links directly to original APK assets published on developers&apos; GitHub Releases. Installation uses your device&apos;s standard Android package installer.
        </p>
      </div>

      <div className="rounded-2xl border border-emerald-200 bg-emerald-50/60 p-6 flex items-start gap-4">
        <ShieldCheck className="w-6 h-6 text-emerald-700 shrink-0 mt-0.5" />
        <div>
          <h2 className="font-display font-bold text-base text-slate-900">
            Keep Google Play Protect Enabled
          </h2>
          <p className="text-sm text-slate-700 mt-1 leading-relaxed">
            Never disable Google Play Protect to install an app. Play Protect helps inspect sideloaded packages on your device. APKHub never modifies developer APKs or attempts to bypass Android security prompts.
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-6 space-y-2">
          <div className="text-xs font-mono font-semibold text-emerald-700">Step 01</div>
          <h3 className="font-display font-bold text-base text-slate-900">
            Download Original APK
          </h3>
          <p className="text-sm text-slate-600 leading-relaxed">
            Tap Download APK on any app page to download the exact release file from the developer&apos;s GitHub Release.
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-6 space-y-2">
          <div className="text-xs font-mono font-semibold text-emerald-700">Step 02</div>
          <h3 className="font-display font-bold text-base text-slate-900">
            Allow Browser / File Source
          </h3>
          <p className="text-sm text-slate-600 leading-relaxed">
            Android may prompt you to allow your browser or file manager to install apps. Exact wording varies by Android version and device manufacturer.
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-6 space-y-2">
          <div className="text-xs font-mono font-semibold text-emerald-700">Step 03</div>
          <h3 className="font-display font-bold text-base text-slate-900">
            Confirm in Package Installer
          </h3>
          <p className="text-sm text-slate-600 leading-relaxed">
            Review the app name and permissions shown by Android&apos;s package installer, then confirm installation.
          </p>
        </div>
      </div>

      <section className="rounded-2xl border border-slate-200 bg-white p-6 space-y-4">
        <div className="flex items-center gap-2.5">
          <FileCheck2 className="w-5 h-5 text-slate-900" />
          <h2 className="font-display text-lg font-bold text-slate-900">
            Verifying SHA-256 Checksums
          </h2>
        </div>
        <p className="text-sm text-slate-600 leading-relaxed">
          Every APK release indexed on APKHub displays the SHA-256 checksum of that specific APK file (<code className="font-mono text-xs bg-slate-100 px-1.5 py-0.5 rounded">apk_file_sha256</code>). You can verify your downloaded file matches before installing:
        </p>
        <pre className="rounded-xl bg-slate-900 text-slate-100 p-4 text-xs font-mono overflow-x-auto">
{`# Linux / macOS
sha256sum app-release.apk

# Windows PowerShell
Get-FileHash app-release.apk -Algorithm SHA256`}
        </pre>
        <div className="flex flex-wrap items-center gap-4 pt-2 text-xs text-slate-600">
          <span className="inline-flex items-center gap-1.5">
            <CheckCircle2 className="w-4 h-4 text-emerald-700" />
            Per-release checksums preserved permanently
          </span>
          <span className="inline-flex items-center gap-1.5">
            <Smartphone className="w-4 h-4 text-emerald-700" />
            Architecture variants clearly labeled
          </span>
        </div>
      </section>

      <div>
        <Link
          to="/explore"
          className="inline-flex items-center justify-center px-5 py-2.5 rounded-xl bg-slate-900 text-white text-sm font-semibold hover:bg-slate-800"
        >
          Browse Apps
        </Link>
      </div>
    </div>
  );
}
