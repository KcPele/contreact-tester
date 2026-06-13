/**
 * Guard that breaks SSE echo loops. While a server-sent event is being applied
 * to the local stores, every sync subscription must stay quiet — otherwise
 * applying "workspace:updated" would schedule a PATCH, which emits another
 * "workspace:updated", and two clients would ping-pong forever. Same for
 * activity entries getting re-POSTed.
 */
let depth = 0;

export function isApplyingRemote(): boolean {
  return depth > 0;
}

/** Re-entrant: nested calls keep the guard up until the outermost exits. */
export function runWithRemoteApply(fn: () => void) {
  depth += 1;
  try {
    fn();
  } finally {
    depth -= 1;
  }
}
