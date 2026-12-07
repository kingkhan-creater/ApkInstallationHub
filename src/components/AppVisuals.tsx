import { useState } from 'react';
import { Package, Smartphone } from 'lucide-react';
import { isAllowedImageSrc } from '../lib/imageUpload.ts';

const ICON_PALETTES = [
  { bg: 'bg-emerald-700', accent: 'text-emerald-100', ring: 'border-emerald-600/20' },
  { bg: 'bg-slate-900', accent: 'text-slate-100', ring: 'border-slate-800/20' },
  { bg: 'bg-teal-700', accent: 'text-teal-100', ring: 'border-teal-600/20' },
  { bg: 'bg-indigo-700', accent: 'text-indigo-100', ring: 'border-indigo-600/20' },
  { bg: 'bg-amber-700', accent: 'text-amber-100', ring: 'border-amber-600/20' },
  { bg: 'bg-sky-700', accent: 'text-sky-100', ring: 'border-sky-600/20' },
];

function hashString(input: string): number {
  let h = 0;
  for (let i = 0; i < input.length; i++) {
    h = (h * 31 + input.charCodeAt(i)) >>> 0;
  }
  return h;
}

export function AppIcon({
  name,
  iconUrl,
  size = 'md',
}: {
  name: string;
  iconUrl?: string;
  size?: 'sm' | 'md' | 'lg';
}) {
  const [failed, setFailed] = useState(false);
  const sizeClass =
    size === 'lg' ? 'w-20 h-20 rounded-2xl text-2xl' : size === 'sm' ? 'w-10 h-10 rounded-xl text-sm' : 'w-14 h-14 rounded-2xl text-lg';

  const palette = ICON_PALETTES[hashString(name) % ICON_PALETTES.length];
  const initials = name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() ?? '')
    .join('') || 'AP';

  if (iconUrl && isAllowedImageSrc(iconUrl) && !failed) {
    return (
      <img
        src={iconUrl}
        alt={`${name} icon`}
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
        className={`${sizeClass} object-cover shrink-0 border border-slate-200 bg-white`}
      />
    );
  }

  return (
    <div
      className={`${sizeClass} ${palette.bg} ${palette.accent} border ${palette.ring} shrink-0 flex items-center justify-center font-display font-bold tracking-tight select-none`}
      aria-hidden="true"
    >
      {initials}
    </div>
  );
}

export function DeveloperAvatar({
  name,
  avatarUrl,
  size = 'md',
}: {
  name: string;
  avatarUrl?: string;
  size?: 'sm' | 'md' | 'lg';
}) {
  const [failed, setFailed] = useState(false);
  const sizeClass =
    size === 'lg' ? 'w-16 h-16 text-lg' : size === 'sm' ? 'w-8 h-8 text-xs' : 'w-11 h-11 text-sm';

  const initials = name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() ?? '')
    .join('') || 'DV';

  if (avatarUrl && isAllowedImageSrc(avatarUrl) && !failed) {
    return (
      <img
        src={avatarUrl}
        alt={name}
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
        className={`${sizeClass} rounded-full object-cover shrink-0 border border-slate-200 bg-slate-100`}
      />
    );
  }

  return (
    <div
      className={`${sizeClass} rounded-full bg-slate-900 text-white font-display font-semibold shrink-0 flex items-center justify-center`}
      aria-hidden="true"
    >
      {initials}
    </div>
  );
}

export function ScreenshotPreview({
  appName,
  imageUrl,
  caption,
  index,
}: {
  appName: string;
  imageUrl: string;
  caption: string;
  index: number;
}) {
  const [failed, setFailed] = useState(false);
  const isRenderable = isAllowedImageSrc(imageUrl);

  if (isRenderable && !failed) {
    return (
      <figure className="shrink-0 w-56 sm:w-64 rounded-2xl border border-slate-200 bg-white overflow-hidden">
        <img
          src={imageUrl}
          alt={caption || `${appName} screenshot ${index + 1}`}
          loading="lazy"
          referrerPolicy="no-referrer"
          onError={() => setFailed(true)}
          className="w-full h-96 object-cover bg-slate-100"
        />
        {caption && (
          <figcaption className="px-3 py-2 text-xs text-slate-600 border-t border-slate-100 truncate">
            {caption}
          </figcaption>
        )}
      </figure>
    );
  }

  // Rich crisp device-frame UI preview for SVG/fallback slots
  return (
    <figure className="shrink-0 w-56 sm:w-64 rounded-2xl border border-slate-200 bg-white overflow-hidden">
      <div className="h-96 bg-slate-950 p-4 flex flex-col justify-between text-slate-100">
        <div className="flex items-center justify-between text-[11px] text-slate-400">
          <span className="font-mono">Android 15</span>
          <Smartphone className="w-3.5 h-3.5 text-emerald-400" />
        </div>
        <div className="space-y-3">
          <div className="w-10 h-10 rounded-xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center">
            <Package className="w-5 h-5 text-emerald-400" />
          </div>
          <div className="font-display font-semibold text-base text-white leading-snug">
            {appName}
          </div>
          <div className="text-xs text-slate-300 leading-relaxed">
            {caption || `Screen ${index + 1} preview`}
          </div>
          <div className="space-y-2 pt-2">
            <div className="h-2.5 w-4/5 rounded bg-slate-800" />
            <div className="h-2.5 w-3/5 rounded bg-slate-800" />
            <div className="h-9 w-full rounded-lg bg-emerald-600/20 border border-emerald-500/30 flex items-center px-3 text-[11px] font-mono text-emerald-300">
              Verified GitHub Build
            </div>
          </div>
        </div>
        <div className="h-1 w-20 bg-slate-700 rounded-full mx-auto" />
      </div>
      {caption && (
        <figcaption className="px-3 py-2 text-xs text-slate-600 border-t border-slate-200 truncate">
          {caption}
        </figcaption>
      )}
    </figure>
  );
}
