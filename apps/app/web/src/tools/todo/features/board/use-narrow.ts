import { useSyncExternalStore } from "react";
import { NARROW_QUERY } from "./free-board.ts";

const subscribe = (listener: () => void): (() => void) => {
  const query = window.matchMedia(NARROW_QUERY);
  query.addEventListener("change", listener);
  return () => query.removeEventListener("change", listener);
};

export const useNarrow = (): boolean => useSyncExternalStore(subscribe, () => window.matchMedia(NARROW_QUERY).matches);
