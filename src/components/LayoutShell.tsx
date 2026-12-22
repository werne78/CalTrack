import type { ReactNode } from 'react';
import { CalendarDays, Scale, Search, SlidersHorizontal, WifiOff } from 'lucide-react';
import { APP_ROUTES, type AppRoute } from '../app/routes';

interface LayoutShellProps {
  activeRoute: AppRoute;
  onNavigate: (route: AppRoute) => void;
  isOnline: boolean;
  children: ReactNode;
}

const ROUTE_ICONS: Record<AppRoute, typeof CalendarDays> = {
  today: CalendarDays,
  search: Search,
  weight: Scale,
  more: SlidersHorizontal,
};

export function LayoutShell({ activeRoute, onNavigate, isOnline, children }: LayoutShellProps) {
  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col">
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur border-b border-slate-200 safe-top">
        <div className="max-w-lg mx-auto px-4 h-14 flex items-center justify-between safe-x">
          <div className="flex items-center gap-2">
            <span
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-600 text-white font-bold text-sm shadow-sm"
              aria-hidden="true"
            >
              CT
            </span>
            <div>
              <h1 className="text-base font-semibold leading-tight text-slate-900">
                CalTrack Local
              </h1>
              <p className="text-[11px] leading-tight text-slate-500">100 % lokal im Browser</p>
            </div>
          </div>

          {!isOnline && (
            <span
              role="status"
              className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-1 text-xs font-medium text-amber-800"
            >
              <WifiOff className="h-3.5 w-3.5" aria-hidden="true" />
              Offline
            </span>
          )}
        </div>
      </header>

      <main className="flex-1 w-full max-w-lg mx-auto px-4 pt-4 pb-24 safe-x">{children}</main>

      <nav
        aria-label="Hauptnavigation"
        className="fixed bottom-0 inset-x-0 z-30 bg-white/95 backdrop-blur border-t border-slate-200 safe-bottom"
      >
        <div className="max-w-lg mx-auto grid grid-cols-4 safe-x">
          {APP_ROUTES.map((route) => {
            const Icon = ROUTE_ICONS[route.id];
            const isActive = activeRoute === route.id;
            return (
              <button
                key={route.id}
                type="button"
                onClick={() => onNavigate(route.id)}
                aria-current={isActive ? 'page' : undefined}
                className={`flex flex-col items-center justify-center py-2.5 min-h-[58px] text-xs font-medium transition-colors ${
                  isActive
                    ? 'text-emerald-700'
                    : 'text-slate-500 hover:text-slate-800 active:text-emerald-600'
                }`}
              >
                <Icon
                  className={`h-5 w-5 mb-0.5 ${isActive ? 'stroke-[2.25]' : 'stroke-[1.75]'}`}
                  aria-hidden="true"
                />
                <span>{route.label}</span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
