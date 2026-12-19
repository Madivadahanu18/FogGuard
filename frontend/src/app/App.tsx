import { lazy, Suspense } from 'react';
import { BrowserRouter, Link, Route, Routes } from 'react-router-dom';
import { AppShell } from '@/components/AppShell';
import { ErrorBoundary } from '@/components/ErrorBoundary';
import { ToastContainer } from '@/components/ToastContainer';
import { PlanTripPage } from '@/pages/PlanTripPage';

const DrivePage = lazy(() => import('@/pages/DrivePage').then((m) => ({ default: m.DrivePage })));
const NearbyPage = lazy(() =>
  import('@/pages/NearbyPage').then((m) => ({ default: m.NearbyPage })),
);
const ReportPage = lazy(() =>
  import('@/pages/ReportPage').then((m) => ({ default: m.ReportPage })),
);
const CameraPage = lazy(() =>
  import('@/pages/CameraPage').then((m) => ({ default: m.CameraPage })),
);
const SosPage = lazy(() => import('@/pages/SosPage').then((m) => ({ default: m.SosPage })));
const SharePage = lazy(() => import('@/pages/SharePage').then((m) => ({ default: m.SharePage })));
const AdminPage = lazy(() => import('@/pages/AdminPage').then((m) => ({ default: m.AdminPage })));
const CameraCalibrationPage = lazy(() =>
  import('@/pages/CameraCalibrationPage').then((m) => ({ default: m.CameraCalibrationPage })),
);
const AboutPage = lazy(() => import('@/pages/AboutPage').then((m) => ({ default: m.AboutPage })));

function RouteFallback() {
  return (
    <div
      role="status"
      className="mx-auto max-w-4xl rounded-xl border border-leaf/70 bg-card p-8 text-center text-sm text-muted shadow-sm"
    >
      Loading view…
    </div>
  );
}

function NotFoundPage() {
  return (
    <div className="mx-auto max-w-lg rounded-xl border border-leaf/70 bg-card p-6 text-center shadow-sm">
      <h1 className="text-xl font-bold text-pine">Page not found</h1>
      <p className="mt-2 text-sm text-ink">The requested route does not exist in FogGuard.</p>
      <Link
        to="/"
        className="mt-4 inline-flex min-h-[44px] items-center rounded-xl bg-moss px-4 py-2 text-sm font-bold text-ink transition-colors hover:bg-pine hover:text-canvas"
      >
        Back to Plan trip
      </Link>
    </div>
  );
}

export function App() {
  return (
    <ErrorBoundary>
      <BrowserRouter>
        <ToastContainer />
        <Suspense fallback={<RouteFallback />}>
          <Routes>
            <Route element={<AppShell />}>
              <Route path="/" element={<PlanTripPage />} />
              <Route path="/drive" element={<DrivePage />} />
              <Route path="/nearby" element={<NearbyPage />} />
              <Route path="/report" element={<ReportPage />} />
              <Route path="/camera" element={<CameraPage />} />
              <Route path="/sos" element={<SosPage />} />
              <Route path="/share/:id" element={<SharePage />} />
              <Route path="/admin" element={<AdminPage />} />
              <Route path="/admin/camera-test" element={<CameraCalibrationPage />} />
              <Route path="/about" element={<AboutPage />} />
              <Route path="*" element={<NotFoundPage />} />
            </Route>
          </Routes>
        </Suspense>
      </BrowserRouter>
    </ErrorBoundary>
  );
}
