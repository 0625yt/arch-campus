/**
 * The scrolling area of every dashboard screen. Phones keep room for the tab bar and the job chip;
 * a sticky bottom bar inside it already sits above that room, so it needs no offset of its own.
 */
export const DASHBOARD_SCROLL =
  "dashboard-canvas flex-1 overflow-y-auto overscroll-contain pb-[calc(84px+env(safe-area-inset-bottom)+var(--material-bar-h,0px)+var(--jobs-dock-h,0px))] md:pb-0";
