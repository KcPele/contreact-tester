import type {
  AiCompletionInput,
  AiCompletionResult,
  NormalizedAiModel,
} from "./types";

export interface AiModelGateway {
  listModels(options?: { signal?: AbortSignal; timeoutMs?: number }): Promise<NormalizedAiModel[]>;
  complete<T>(input: AiCompletionInput<T>): Promise<AiCompletionResult<T>>;
}
