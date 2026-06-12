/**
 * Simple registry so debug panels (calldata decoder, signature debugger) can
 * accept dragged values. Each panel registers a callback keyed by its panel
 * kind; `useDragMapping` calls it when a drop lands on a `debug:*` target.
 *
 * targetKey convention: `debug:<panelKind>:<fieldName>`
 *   e.g. `debug:calldata-decoder:data`
 *        `debug:signature-debugger:message`
 */

type DebugDropHandler = (field: string, value: unknown) => void;

const handlers = new Map<string, DebugDropHandler>();

export function registerDebugDropHandler(
  panelKind: string,
  handler: DebugDropHandler,
): () => void {
  handlers.set(panelKind, handler);
  return () => {
    handlers.delete(panelKind);
  };
}

/**
 * Returns true if the drop was handled by a debug panel.
 */
export function handleDebugDrop(targetKey: string, value: unknown): boolean {
  if (!targetKey.startsWith("debug:")) return false;
  const rest = targetKey.slice(6);
  const sep = rest.indexOf(":");
  if (sep === -1) return false;
  const panelKind = rest.slice(0, sep);
  const field = rest.slice(sep + 1);
  const handler = handlers.get(panelKind);
  if (!handler) return false;
  handler(field, value);
  return true;
}
