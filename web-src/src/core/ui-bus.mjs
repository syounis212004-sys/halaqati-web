/* Halaqati Web — G13 UI Mount Event Bus (incremental MutationObserver replacement) */
const listeners = new Map();

export function emitUiMount(route, root) {
  const fns = listeners.get(route);
  if (!fns || !fns.size) return;
  for (const fn of fns) {
    try {
      fn(root);
    } catch (err) {
      console.error('[ui-bus]', route, err);
    }
  }
}

export function onUiMount(route, fn) {
  if (!listeners.has(route)) listeners.set(route, new Set());
  listeners.get(route).add(fn);
  return () => listeners.get(route)?.delete(fn);
}

if (typeof window !== 'undefined') {
  window.HalaqatiUiBus = { emitUiMount, onUiMount };
}
