"use client";

import { useSyncExternalStore } from "react";

const subscribe = (cb: () => void) => {
  window.addEventListener("hashchange", cb);
  return () => window.removeEventListener("hashchange", cb);
};

/** Current URL hash without '#'. Hash-based routes keep the app fully static (no server). */
export function useHash() {
  return useSyncExternalStore(subscribe, () => window.location.hash.slice(1), () => "");
}
