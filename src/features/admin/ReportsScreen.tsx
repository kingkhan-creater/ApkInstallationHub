import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import { apiRequest } from '../../lib/api.ts';
import { formatDate } from '../../types/apkhub.ts';
import { useAuth } from '../auth/AuthContext.tsx';
import { SeoHead } from '../../components/SeoHead.tsx';
import { EmptyState, ErrorState, ForbiddenState, LoadingState, UnauthorizedState } from '../../components/StateViews.tsx';

interface ReportRow {
  id: number;
  reason: string;
  details: string;
  status: string;
  adminNotes: string;
  createdAt: string;
  app: { id: number; name: string; slug: string; status: string } | null;
  developer: { id: number; username: string; displayName: string } | null;
}

export function ReportsScreen() {
  const { user, loading: authLoading } = useAuth();
  const [reports, setReports] = useState<ReportRow[]>([]);
  const [notesDraft, setNotesDraft] = useState<Record<number, string>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadReports = useCallback(async () => {
    if (!user || user.role !== 'admin') return;
    setLoading(true);
    setError(null);
    try {
      const res = await apiRequest<{ reports: ReportRow[] }>('/api/admin/reports');
      setReports(res.reports);
      const map: Record<number, string> = {};
      for (const r of res.reports) map[r.id] = r.adminNotes || '';
      setNotesDraft(map);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load reports.');
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    if (user?.role === 'admin') loadReports();
    else if (!authLoading) setLoading(false);
  }, [user, authLoading, loadReports]);

  const updateReport = async (reportId: number, status: string) => {
    await apiRequest(`/api/admin/reports/${reportId}`, {
      method: 'PATCH',
      body: JSON.stringify({ status, adminNotes: notesDraft[reportId] || '' }),
    });
    await loadReports();
  };

  if (authLoading || (user?.role === 'admin' && loading)) return <LoadingState />;
  if (!user) return <UnauthorizedState />;
  if (user.role !== 'admin') return <ForbiddenState />;
  if (error) return <ErrorState message={error} onRetry={loadReports} />;

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 py-8 space-y-6">
      <SeoHead title="Abuse Reports — APKHub Admin" description="Review and resolve user-submitted abuse and malware reports." />

      <div>
        <Link to="/admin" className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 mb-1">
          <ArrowLeft className="w-3.5 h-3.5" />
          Admin Overview
        </Link>
        <h1 className="font-display text-2xl font-bold text-slate-900">Reports Queue</h1>
      </div>

      {reports.length === 0 ? (
        <EmptyState title="No reports in queue" description="All user abuse and broken-APK reports have been cleared." />
      ) : (
        <div className="space-y-4">
          {reports.map((rep) => (
            <div key={rep.id} className="rounded-2xl border border-slate-200 bg-white p-6 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <div className="font-semibold text-sm text-slate-900">
                    Reason: <span className="font-mono">{rep.reason}</span> · Status:{' '}
                    <span className="capitalize">{rep.status}</span>
                  </div>
                  <div className="text-xs text-slate-500 mt-0.5">
                    App: {rep.app ? <Link to={`/admin/apps/${rep.app.id}`} className="underline">{rep.app.name}</Link> : 'Deleted'}{' '}
                    · Developer: {rep.developer?.displayName || 'Unknown'} · Created {formatDate(rep.createdAt)}
                  </div>
                </div>
              </div>

              {rep.details && (
                <p className="text-sm text-slate-700 bg-slate-50 rounded-xl p-3 border border-slate-200">
                  {rep.details}
                </p>
              )}

              <div className="flex flex-col sm:flex-row gap-3">
                <input
                  type="text"
                  value={notesDraft[rep.id] ?? ''}
                  onChange={(e) => setNotesDraft({ ...notesDraft, [rep.id]: e.target.value })}
                  placeholder="Admin moderation notes..."
                  className="flex-1 h-10 px-3 rounded-xl border border-slate-300 text-xs"
                />
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => updateReport(rep.id, 'investigating')}
                    className="px-3 py-2 rounded-lg border border-slate-300 text-xs font-semibold text-slate-800 hover:bg-slate-50"
                  >
                    Investigate
                  </button>
                  <button
                    type="button"
                    onClick={() => updateReport(rep.id, 'resolved')}
                    className="px-3 py-2 rounded-lg bg-emerald-700 text-white text-xs font-semibold hover:bg-emerald-800"
                  >
                    Resolve
                  </button>
                  <button
                    type="button"
                    onClick={() => updateReport(rep.id, 'dismissed')}
                    className="px-3 py-2 rounded-lg border border-slate-300 text-xs font-semibold text-slate-600 hover:bg-slate-50"
                  >
                    Dismiss
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
