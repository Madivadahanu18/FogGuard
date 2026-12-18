import { useEffect } from 'react';
import clsx from 'clsx';
import {
  AlertTriangle,
  CloudFog,
  Compass,
  Info,
  MapPin,
  MessageSquareWarning,
  Navigation,
  PhoneCall,
  ShieldCheck,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { Link, NavLink, Outlet, useLocation, useSearchParams } from 'react-router-dom';
import { useAppStore, useToastStore } from '@/store';

interface NavItem {
  to: string;
  label: string;
  shortLabel: string;
  icon: typeof Compass;
  mobileNav?: boolean;
}

const NAV_ITEMS: NavItem[] = [
  { to: '/', label: 'Plan trip', shortLabel: 'Plan', icon: Compass, mobileNav: true },
  { to: '/drive', label: 'Drive mode', shortLabel: 'Drive', icon: Navigation, mobileNav: true },
  { to: '/nearby', label: 'Nearby stops', shortLabel: 'Nearby', icon: MapPin, mobileNav: true },
  {
    to: '/report',
    label: 'Report fog',
    shortLabel: 'Report',
    icon: MessageSquareWarning,
    mobileNav: true,
  },
  { to: '/sos', label: 'SOS & Help', shortLabel: 'SOS', icon: PhoneCall, mobileNav: false },
  { to: '/admin', label: 'Admin review', shortLabel: 'Admin', icon: ShieldCheck, mobileNav: false },
  { to: '/about', label: 'About & Sources', shortLabel: 'About', icon: Info, mobileNav: true },
];

export function AppShell() {
  const location = useLocation();
  const [searchParams, setSearchParams] = useSearchParams();

  const mode = useAppStore((state) => state.mode);
  const isOnline = useAppStore((state) => state.isOnline);
  const setMode = useAppStore((state) => state.setMode);
  const toggleMode = useAppStore((state) => state.toggleMode);
  const setIsOnline = useAppStore((state) => state.setIsOnline);
  const pushToast = useToastStore((state) => state.pushToast);

  const demoParam = searchParams.get('demo') === '1';

  useEffect(() => {
    if (demoParam) {
      setMode('demo');
    }
  }, [demoParam, setMode]);

  useEffect(() => {
    const handleOnline = () => {
      setIsOnline(true);
      pushToast({
        title: 'Connection restored',
        description: 'Live weather and route updates are available.',
        variant: 'success',
      });
    };
    const handleOffline = () => {
      setIsOnline(false);
      pushToast({
        title: 'Offline mode active',
        description: 'Cached route observations remain available.',
        variant: 'warning',
      });
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, [pushToast, setIsOnline]);

  const handleToggleMode = () => {
    const nextMode = mode === 'live' ? 'demo' : 'live';
    if (nextMode === 'live' && searchParams.get('demo') === '1') {
      const nextParams = new URLSearchParams(searchParams);
      nextParams.delete('demo');
      setSearchParams(nextParams, { replace: true });
    }
    toggleMode();
    pushToast({
      title: nextMode === 'demo' ? 'Demo mode enabled' : 'Live mode enabled',
      description:
        nextMode === 'demo'
          ? 'Showing simulated winter fog corridor scenarios.'
          : 'Using live backend and cached observations.',
      variant: nextMode === 'demo' ? 'warning' : 'info',
    });
  };

  const hideFloatingSos =
    location.pathname.startsWith('/share') || location.pathname.startsWith('/admin');

  const mobileItems = NAV_ITEMS.filter((item) => item.mobileNav);

  return (
    <div className="flex min-h-screen flex-col bg-slate-950 text-slate-50">
      <div className="sticky top-0 z-40">
        {mode === 'demo' ? (
          <div
            role="status"
            data-testid="demo-banner"
            className="flex items-center justify-center gap-2 border-b border-yellow-600 bg-yellow-400 px-3 py-1.5 text-center text-xs font-extrabold uppercase tracking-wider text-slate-950 sm:text-sm"
          >
            <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>DEMO DATA — simulated</span>
          </div>
        ) : null}

        <header className="border-b border-slate-800 bg-slate-900/95 backdrop-blur">
          <div className="mx-auto flex h-14 max-w-screen-2xl items-center justify-between gap-2 px-3 sm:px-5">
            <Link
              to="/"
              className="flex min-h-[44px] items-center gap-2 rounded-lg px-1.5 text-lg font-extrabold tracking-tight text-white hover:text-amber-300"
            >
              <CloudFog className="h-6 w-6 text-amber-400" aria-hidden="true" />
              <span>FogGuard</span>
            </Link>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleToggleMode}
                data-testid="mode-toggle"
                aria-label={`Switch data mode. Currently ${mode === 'demo' ? 'DEMO' : 'LIVE'}`}
                className={clsx(
                  'inline-flex min-h-[36px] items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-bold uppercase tracking-wider transition-colors',
                  mode === 'demo'
                    ? 'border-yellow-400 bg-yellow-400/20 text-yellow-200 hover:bg-yellow-400/30'
                    : 'border-emerald-500 bg-emerald-500/20 text-emerald-200 hover:bg-emerald-500/30',
                )}
              >
                <span
                  aria-hidden="true"
                  className={clsx(
                    'h-2 w-2 rounded-full',
                    mode === 'demo' ? 'bg-yellow-300' : 'bg-emerald-400',
                  )}
                />
                <span>{mode === 'demo' ? 'DEMO' : 'LIVE'}</span>
              </button>

              <div
                data-testid="online-indicator"
                aria-live="polite"
                className={clsx(
                  'inline-flex min-h-[36px] items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold',
                  isOnline
                    ? 'border-slate-700 bg-slate-800 text-emerald-300'
                    : 'border-amber-500 bg-amber-950/60 text-amber-200',
                )}
              >
                {isOnline ? (
                  <Wifi className="h-3.5 w-3.5" aria-hidden="true" />
                ) : (
                  <WifiOff className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                <span>{isOnline ? 'Online' : 'Offline'}</span>
              </div>
            </div>
          </div>
        </header>
      </div>

      <div className="mx-auto flex w-full max-w-screen-2xl flex-1">
        <aside
          aria-label="Primary navigation"
          className="hidden w-60 shrink-0 flex-col border-r border-slate-800 bg-slate-900/60 p-3 md:flex"
        >
          <nav className="flex flex-col gap-1.5">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              return (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.to === '/'}
                  className={({ isActive }) =>
                    clsx(
                      'flex min-h-[44px] items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-semibold transition-colors',
                      isActive
                        ? 'border border-amber-400/50 bg-amber-400/15 text-amber-200'
                        : 'text-slate-200 hover:bg-slate-800 hover:text-white',
                    )
                  }
                >
                  <Icon className="h-5 w-5 shrink-0" aria-hidden="true" />
                  <span>{item.label}</span>
                </NavLink>
              );
            })}
          </nav>
        </aside>

        <main className="min-w-0 flex-1 px-4 pb-24 pt-5 md:px-8 md:pb-10">
          <Outlet />
        </main>
      </div>

      {!hideFloatingSos ? (
        <Link
          to="/sos"
          data-testid="floating-sos-btn"
          aria-label="Emergency SOS"
          className="fixed bottom-20 right-4 z-40 inline-flex h-14 min-w-[56px] items-center justify-center gap-2 rounded-full border-2 border-red-200 bg-red-600 px-5 text-base font-extrabold tracking-wide text-white shadow-2xl transition-transform hover:scale-105 hover:bg-red-500 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white md:bottom-6 md:right-6"
        >
          <PhoneCall className="h-5 w-5 shrink-0" aria-hidden="true" />
          <span>SOS</span>
        </Link>
      ) : null}

      <nav
        aria-label="Mobile navigation"
        className="fixed inset-x-0 bottom-0 z-30 border-t border-slate-800 bg-slate-900/95 backdrop-blur md:hidden"
      >
        <ul className="grid grid-cols-5">
          {mobileItems.map((item) => {
            const Icon = item.icon;
            return (
              <li key={item.to}>
                <NavLink
                  to={item.to}
                  end={item.to === '/'}
                  className={({ isActive }) =>
                    clsx(
                      'flex min-h-[56px] flex-col items-center justify-center gap-1 px-1 py-1.5 text-[11px] font-semibold transition-colors',
                      isActive ? 'text-amber-300' : 'text-slate-300 hover:text-white',
                    )
                  }
                >
                  <Icon className="h-5 w-5" aria-hidden="true" />
                  <span>{item.shortLabel}</span>
                </NavLink>
              </li>
            );
          })}
        </ul>
      </nav>
    </div>
  );
}
