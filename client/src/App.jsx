import { Route, Routes } from 'react-router-dom';
import { lazy, Suspense } from 'react';
import AppLayout from './layouts/AppLayout.jsx';
import OverviewPage from './pages/OverviewPage.jsx';
import NotFoundPage from './pages/NotFoundPage.jsx';
import AuthPage from './pages/AuthPage.jsx';
import DashboardPage from './pages/DashboardPage.jsx';
import { GuestRoute, ProtectedRoute } from './components/SessionBoundary.jsx';
import ControlRoomLayout from './layouts/ControlRoomLayout.jsx';
const CloudAccountsPage = lazy(() => import('./pages/CloudAccountsPage.jsx'));
const AnalyticsPage = lazy(() => import('./pages/AnalyticsPage.jsx'));
const ForecastPage = lazy(() => import('./pages/ForecastPage.jsx'));
const BudgetsPage = lazy(() => import('./pages/BudgetsPage.jsx'));
const BudgetFormPage = lazy(() => import('./pages/BudgetFormPage.jsx'));
const BudgetDetailPage = lazy(() => import('./pages/BudgetDetailPage.jsx'));
const BudgetAlertsPage = lazy(() => import('./pages/BudgetAlertsPage.jsx'));
const AnomaliesPage = lazy(() => import('./pages/AnomaliesPage.jsx'));
const AnomalyDetailPage = lazy(() => import('./pages/AnomalyDetailPage.jsx'));
const ResourcesPage = lazy(() => import('./pages/ResourcesPage.jsx'));
const ResourceDetailPage = lazy(() => import('./pages/ResourceDetailPage.jsx'));
const RecommendationsPage = lazy(
  () => import('./pages/RecommendationsPage.jsx'),
);
const RecommendationDetailPage = lazy(
  () => import('./pages/RecommendationDetailPage.jsx'),
);
const AdvisorPage = lazy(() => import('./pages/AdvisorPage.jsx'));
const AddCloudAccountPage = lazy(
  () => import('./pages/AddCloudAccountPage.jsx'),
);
const BillingImportPage = lazy(() => import('./pages/BillingImportPage.jsx'));
const SyncHistoryPage = lazy(() => import('./pages/SyncHistoryPage.jsx'));
const CloudAccountDetailPage = lazy(
  () => import('./pages/CloudAccountDetailPage.jsx'),
);

export default function App() {
  return (
    <Suspense
      fallback={
        <p role="status" className="p-8 text-sm text-muted">
          Loading workspace…
        </p>
      }
    >
      <Routes>
        <Route element={<ProtectedRoute />}>
          <Route element={<ControlRoomLayout />}>
            <Route path="/analytics" element={<AnalyticsPage />} />
            <Route
              path="/analytics/investigate"
              element={<AnalyticsPage investigation />}
            />
            <Route path="/forecast" element={<ForecastPage />} />
            <Route path="/budgets" element={<BudgetsPage />} />
            <Route path="/budgets/new" element={<BudgetFormPage />} />
            <Route path="/budgets/:id" element={<BudgetDetailPage />} />
            <Route path="/budgets/:id/edit" element={<BudgetFormPage edit />} />
            <Route path="/alerts" element={<BudgetAlertsPage />} />
            <Route path="/anomalies" element={<AnomaliesPage />} />
            <Route path="/anomalies/:id" element={<AnomalyDetailPage />} />
            <Route path="/resources" element={<ResourcesPage />} />
            <Route path="/resources/:id" element={<ResourceDetailPage />} />
            <Route path="/recommendations" element={<RecommendationsPage />} />
            <Route
              path="/recommendations/:id"
              element={<RecommendationDetailPage />}
            />
            <Route path="/advisor" element={<AdvisorPage />} />
            <Route path="/cloud-accounts" element={<CloudAccountsPage />} />
            <Route
              path="/cloud-accounts/new"
              element={<AddCloudAccountPage />}
            />
            <Route
              path="/cloud-accounts/:id"
              element={<CloudAccountDetailPage />}
            />
            <Route path="/billing/import" element={<BillingImportPage />} />
            <Route path="/sync-history" element={<SyncHistoryPage />} />
          </Route>
        </Route>
        <Route element={<GuestRoute />}>
          <Route path="/login" element={<AuthPage key="login" />} />
          <Route
            path="/register"
            element={<AuthPage key="register" registration />}
          />
        </Route>
        <Route element={<AppLayout />}>
          <Route index element={<OverviewPage />} />
          <Route element={<ProtectedRoute />}>
            <Route path="/dashboard" element={<DashboardPage />} />
          </Route>
          <Route path="*" element={<NotFoundPage />} />
        </Route>
      </Routes>
    </Suspense>
  );
}
