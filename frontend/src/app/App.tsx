import { BrowserRouter, Link, Route, Routes } from 'react-router-dom';
import { AppShell } from '@/components/AppShell';
import { ErrorBoundary } from '@/components/ErrorBoundary';
import { ToastContainer } from '@/components/ToastContainer';
import { AboutPage } from '@/pages/AboutPage';
import { AdminPage } from '@/pages/AdminPage';
import { DrivePage } from '@/pages/DrivePage';
import { NearbyPage } from '@/pages/NearbyPage';
import { PlanTripPage } from '@/pages/PlanTripPage';
import { ReportPage } from '@/pages/ReportPage';
import { SharePage } from '@/pages/SharePage';
import { SosPage } from '@/pages/SosPage';

function NotFoundPage() {
  return (
    <div className="mx-auto max-w-lg rounded-2xl border border-slate-800 bg-slate-900 p-6 text-center">
      <h1 className="text-xl font-bold text-white">Page not found</h1>
      <p className="mt-2 text-sm text-slate-300">The requested route does not exist in FogGuard.</p>
      <Link
        to="/"
        className="mt-4 inline-flex min-h-[44px] items-center rounded-xl bg-amber-400 px-4 py-2 text-sm font-bold text-slate-950 hover:bg-amber-300"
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
        <Routes>
          <Route element={<AppShell />}>
            <Route path="/" element={<PlanTripPage />} />
            <Route path="/drive" element={<DrivePage />} />
            <Route path="/nearby" element={<NearbyPage />} />
            <Route path="/report" element={<ReportPage />} />
            <Route path="/sos" element={<SosPage />} />
            <Route path="/share/:id" element={<SharePage />} />
            <Route path="/admin" element={<AdminPage />} />
            <Route path="/about" element={<AboutPage />} />
            <Route path="*" element={<NotFoundPage />} />
          </Route>
        </Routes>
      </BrowserRouter>
    </ErrorBoundary>
  );
}
