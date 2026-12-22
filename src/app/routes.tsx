export type AppRoute = 'today' | 'search' | 'weight' | 'more';

export interface RouteMeta {
  id: AppRoute;
  label: string;
}

export const APP_ROUTES: RouteMeta[] = [
  { id: 'today', label: 'Heute' },
  { id: 'search', label: 'Suche' },
  { id: 'weight', label: 'Gewicht' },
  { id: 'more', label: 'Mehr' },
];
