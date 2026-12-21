export type PlotCsCtsMapping = Record<string, Record<string, string[]>>;

let mapping: PlotCsCtsMapping = {};
let loaded = false;
let pending: Promise<PlotCsCtsMapping> | null = null;
const listeners = new Set<() => void>();

export function getPlotCsCtsMapping(): PlotCsCtsMapping {
  return mapping;
}

export function isPlotCsCtsMappingLoaded(): boolean {
  return loaded;
}

export function subscribePlotCsCtsMapping(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Load the ward → village → CS/CTS mapping from Supabase once. */
export function loadPlotCsCtsMapping(): Promise<PlotCsCtsMapping> {
  if (loaded) return Promise.resolve(mapping);
  if (pending) return pending;
  if (typeof window === "undefined") return Promise.resolve(mapping);

  pending = fetch("/api/plot-cs-cts-mapping")
    .then(async (response) => {
      const data = (await response.json()) as { mapping?: PlotCsCtsMapping | null };
      if (!response.ok || !data.mapping) {
        throw new Error("Could not load CS/CTS mapping");
      }
      mapping = data.mapping;
      loaded = true;
      listeners.forEach((listener) => listener());
      return mapping;
    })
    .catch(() => mapping)
    .finally(() => {
      pending = null;
    });

  return pending;
}
