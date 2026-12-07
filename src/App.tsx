import { BrowserRouter, Route, Routes } from 'react-router-dom';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import { AuthProvider } from './features/auth/AuthContext.tsx';
import { Layout } from './components/Layout.tsx';
import { NotFoundState } from './components/StateViews.tsx';

import { HomeScreen } from './features/apps/HomeScreen.tsx';
import { ExploreAppsScreen } from './features/apps/ExploreAppsScreen.tsx';
import { AppDetailScreen } from './features/apps/AppDetailScreen.tsx';
import { FDroidAppDetailScreen } from './features/fdroid/FDroidAppDetailScreen.tsx';
import { DownloadScreen } from './features/downloads/DownloadScreen.tsx';
import { DeveloperProfileScreen } from './features/developers/DeveloperProfileScreen.tsx';
import { InstallGuideScreen } from './features/apps/InstallGuideScreen.tsx';

import { ContinueWithGitHubScreen } from './features/github/ContinueWithGitHubScreen.tsx';
import { DeveloperDashboardScreen } from './features/developers/DeveloperDashboardScreen.tsx';
import { AddAppScreen } from './features/apps/AddAppScreen.tsx';
import { ReleaseManagementScreen } from './features/releases/ReleaseManagementScreen.tsx';
import { GitHubIntegrationScreen } from './features/github/GitHubIntegrationScreen.tsx';

import { AdminDashboardScreen } from './features/admin/AdminDashboardScreen.tsx';
import { AppModerationScreen } from './features/admin/AppModerationScreen.tsx';
import { ReportsScreen } from './features/admin/ReportsScreen.tsx';

export default function App() {
  return (
    <ErrorBoundary>
      <BrowserRouter>
        <AuthProvider>
          <Layout>
            <Routes>
              {/* Public Website */}
              <Route path="/" element={<HomeScreen />} />
              <Route path="/explore" element={<ExploreAppsScreen />} />
              <Route path="/search" element={<ExploreAppsScreen />} />
              <Route path="/install-guide" element={<InstallGuideScreen />} />
              <Route path="/apps/fdroid/:packageName" element={<FDroidAppDetailScreen />} />
              <Route path="/apps/:slug" element={<AppDetailScreen />} />
              <Route path="/apps/:slug/releases/:version" element={<AppDetailScreen />} />
              <Route path="/apps/:slug/download" element={<DownloadScreen />} />
              <Route path="/developers/:username" element={<DeveloperProfileScreen />} />

              {/* Developer Onboarding & Dashboard */}
              <Route path="/login" element={<ContinueWithGitHubScreen />} />
              <Route path="/onboarding" element={<ContinueWithGitHubScreen />} />
              <Route path="/dashboard" element={<DeveloperDashboardScreen />} />
              <Route path="/dashboard/apps" element={<DeveloperDashboardScreen />} />
              <Route path="/dashboard/apps/new" element={<AddAppScreen />} />
              <Route path="/dashboard/apps/:id" element={<ReleaseManagementScreen />} />
              <Route path="/dashboard/apps/:id/releases" element={<ReleaseManagementScreen />} />
              <Route path="/dashboard/apps/:id/settings" element={<ReleaseManagementScreen />} />
              <Route path="/dashboard/github" element={<GitHubIntegrationScreen />} />
              <Route path="/dashboard/analytics" element={<DeveloperDashboardScreen />} />
              <Route path="/dashboard/profile" element={<DeveloperDashboardScreen />} />
              <Route path="/dashboard/settings" element={<DeveloperDashboardScreen />} />

              {/* Admin Panel */}
              <Route path="/admin" element={<AdminDashboardScreen />} />
              <Route path="/admin/fdroid" element={<AdminDashboardScreen />} />
              <Route path="/admin/apps" element={<AppModerationScreen />} />
              <Route path="/admin/apps/:id" element={<AppModerationScreen />} />
              <Route path="/admin/developers" element={<AdminDashboardScreen />} />
              <Route path="/admin/reports" element={<ReportsScreen />} />
              <Route path="/admin/categories" element={<AdminDashboardScreen />} />
              <Route path="/admin/featured" element={<AdminDashboardScreen />} />
              <Route path="/admin/audit-logs" element={<AdminDashboardScreen />} />
              <Route path="/admin/settings" element={<AdminDashboardScreen />} />

              <Route path="*" element={<NotFoundState />} />
            </Routes>
          </Layout>
        </AuthProvider>
      </BrowserRouter>
    </ErrorBoundary>
  );
}
