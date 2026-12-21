import type { DurableCollection } from "../ports/PersistencePort";

/** Exposes a Map as a DurableCollection. `revive` rebuilds non-JSON parts (methods, Dates). */
export function mapCollection<V>(
  name: string,
  map: Map<string, V>,
  revive: (raw: any, id: string) => V = (raw) => raw as V
): DurableCollection {
  return {
    name,
    snapshot: () => Array.from(map.entries()),
    restore: (entries) => {
      map.clear();
      for (const [id, raw] of entries) map.set(id, revive(raw, id));
    },
  };
}

/** Exposes a single mutable value as a one-entry DurableCollection. */
export function singletonCollection<V>(
  name: string,
  get: () => V,
  set: (value: V) => void
): DurableCollection {
  return {
    name,
    snapshot: () => [["singleton", get()]],
    restore: (entries) => {
      const found = entries.find(([id]) => id === "singleton");
      if (found) set(found[1] as V);
    },
  };
}
