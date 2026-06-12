/**
 * Guard that breaks SSE echo loops. While a server-sent event is being applied
 * to the local stores, every sync subscription must stay quiet — otherwise
 * applying "workspace:updated" would schedule a PATCH, which emits another
 * "workspace:updated", and two clients would ping-pong forever. Same for
 * activity entries getting re-POSTed.
 */
let applying = false;

export function isApplyingRemote(): boolean {
  return applying;
}

export function runWithRemoteApply(fn: () => void) {
  applying = true;
  try {
    fn();
  } finally {
    applying = false;
  }
}
