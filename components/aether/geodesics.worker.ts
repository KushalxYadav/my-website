// Builds the geodesic tables off the main thread.
import { buildTables } from "./geodesics";

self.onmessage = () => {
  const t = buildTables((p) => (self as unknown as Worker).postMessage({ p }));
  (self as unknown as Worker).postMessage({ done: true, uw: t.uw, meta: t.meta }, [t.uw.buffer, t.meta.buffer]);
};
