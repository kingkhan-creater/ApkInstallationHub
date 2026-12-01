/**
 * Isolated Advertisement Module (PRD Section 28 — NON-NEGOTIABLE).
 *
 * All advertisement provider logic is contained strictly in this file so
 * test placements can be switched to production without touching screen files.
 * Placements are clearly labeled "Sponsored" and never mimic APK download buttons.
 */

export interface AdSlotProps {
  slotId: 'home-banner' | 'explore-inline' | 'app-detail-sidebar';
  className?: string;
}

const ADS_ENABLED = import.meta.env.VITE_ADS_ENABLED === 'true';
const ADS_CLIENT_ID = import.meta.env.VITE_ADS_CLIENT_ID || '';

export function Ads({ slotId, className = '' }: AdSlotProps) {
  // Keep UI clean when ads are disabled in environment config
  if (!ADS_ENABLED) {
    return null;
  }

  return (
    <aside
      aria-label="Sponsored advertisement"
      data-ad-slot={slotId}
      data-ad-client={ADS_CLIENT_ID || 'test-mode'}
      className={`rounded-xl border border-slate-200 bg-slate-100/70 p-4 text-slate-600 ${className}`}
    >
      <div className="flex items-center justify-between text-xs text-slate-500 mb-1.5">
        <span className="font-medium">Sponsored</span>
        <span className="font-mono text-[11px]">{slotId}</span>
      </div>
      <p className="text-xs leading-relaxed text-slate-600">
        Independent developer tooling &amp; Android cloud build infrastructure.
      </p>
    </aside>
  );
}
