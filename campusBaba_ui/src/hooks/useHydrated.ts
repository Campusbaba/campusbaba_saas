"use client";

import { useSyncExternalStore } from "react";

const subscribe = () => () => {};

/**
 * False during prerender/SSR and the hydration pass, true afterwards.
 * Use it to gate text that depends on the visitor's clock or locale (greetings,
 * "today" labels) so the prerendered HTML never disagrees with the client.
 */
export function useHydrated(): boolean {
  return useSyncExternalStore(subscribe, () => true, () => false);
}
