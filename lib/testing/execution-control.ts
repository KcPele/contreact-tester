export type ExecutionControlOptions = {
  timeoutMs?: number;
  signal?: AbortSignal;
};

export class TestTimeoutError extends Error {
  readonly code = "timeout" as const;

  constructor(readonly timeoutMs: number) {
    super(`Request timed out after ${timeoutMs} ms`);
    this.name = "TestTimeoutError";
  }
}

export class TestCanceledError extends Error {
  readonly code = "canceled" as const;

  constructor() {
    super("Request was canceled");
    this.name = "TestCanceledError";
  }
}

export async function executeWithControls<T>(
  execute: (signal: AbortSignal) => Promise<T>,
  options: ExecutionControlOptions
): Promise<T> {
  if (options.signal?.aborted) throw new TestCanceledError();
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  let cancel: (() => void) | undefined;
  const interrupted = new Promise<never>((_resolve, reject) => {
    if (options.signal) {
      cancel = () => {
        const error = new TestCanceledError();
        controller.abort(error);
        reject(error);
      };
      options.signal.addEventListener("abort", cancel, { once: true });
    }
    if (options.timeoutMs !== undefined) {
      timer = setTimeout(() => {
        const error = new TestTimeoutError(options.timeoutMs as number);
        controller.abort(error);
        reject(error);
      }, options.timeoutMs);
    }
  });
  try {
    return await Promise.race([execute(controller.signal), interrupted]);
  } finally {
    if (timer !== undefined) clearTimeout(timer);
    if (cancel && options.signal) options.signal.removeEventListener("abort", cancel);
  }
}

export async function waitForRetry(
  delayMs: number,
  signal?: AbortSignal
): Promise<void> {
  if (signal?.aborted) throw new TestCanceledError();
  if (delayMs <= 0) return;
  await new Promise<void>((resolve, reject) => {
    const cleanup = () => signal?.removeEventListener("abort", cancel);
    const timer = setTimeout(() => {
      cleanup();
      resolve();
    }, delayMs);
    const cancel = () => {
      clearTimeout(timer);
      cleanup();
      reject(new TestCanceledError());
    };
    signal?.addEventListener("abort", cancel, { once: true });
  });
}
