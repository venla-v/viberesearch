import React, { createContext, useContext, useEffect, useState } from 'react';
import { BackHandler } from 'react-native';

// shortcut: a minimal tab + stack navigator instead of react-navigation; switch if deep links or native transitions are needed.
export type Route = { name: string; params?: any };
export type Tab = 'workout' | 'templates' | 'history' | 'stats' | 'settings';

interface Nav {
  tab: Tab; stack: Route[]; canGoBack: boolean;
  setTab: (t: Tab) => void; push: (name: string, params?: any) => void; pop: () => void; replace: (name: string, params?: any) => void;
}
const Ctx = createContext<Nav>(null as any);
export const useNav = () => useContext(Ctx);
/** How deep the current screen sits in its tab's stack (0 = tab root); screens use it to decide whether to show Back. */
export const NavDepth = createContext(0);

export function NavProvider({ children }: { children: React.ReactNode }) {
  const [tab, setTabState] = useState<Tab>('workout');
  const [stacks, setStacks] = useState<Record<Tab, Route[]>>({ workout: [], templates: [], history: [], stats: [], settings: [] });
  const stack = stacks[tab];
  const update = (f: (r: Route[]) => Route[]) => setStacks((x) => ({ ...x, [tab]: f(x[tab]) }));
  const nav: Nav = {
    tab, stack, canGoBack: stack.length > 0,
    setTab: (t) => (t === tab ? setStacks((x) => ({ ...x, [t]: [] })) : setTabState(t)),
    push: (name, params) => update((r) => [...r, { name, params }]),
    pop: () => update((r) => r.slice(0, -1)),
    replace: (name, params) => update((r) => [...r.slice(0, -1), { name, params }]),
  };
  // Android hardware back pops the current stack.
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (!stack.length) return false;
      nav.pop();
      return true;
    });
    return () => sub.remove();
  });
  return <Ctx.Provider value={nav}>{children}</Ctx.Provider>;
}
