import { createContext, useContext } from 'react';

export type Tab = 'workout' | 'history' | 'stats' | 'library' | 'settings';
export type Route =
  | { name: 'active' }
  | { name: 'template'; id?: string }
  | { name: 'session'; id: string }
  | { name: 'editSession'; id: string }
  | { name: 'exercise'; id: string };

export interface Nav {
  push: (r: Route) => void;
  pop: () => void;
  /** Switch tab and clear the stack, optionally pushing a route on top. */
  reset: (tab: Tab, r?: Route) => void;
}

export const NavCtx = createContext<Nav | null>(null);
export const useNav = () => useContext(NavCtx)!;
