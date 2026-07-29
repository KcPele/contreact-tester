import { z } from "zod";

const successSchema = z.object({
  ok: z.literal(true),
  data: z.object({
    text: z.string(),
    sourceUrl: z.string(),
  }),
});

const errorSchema = z.object({
  ok: z.literal(false),
  error: z.string(),
});

export async function fetchOpenApiDocument(url: string, signal?: AbortSignal): Promise<{
  text: string;
  sourceUrl: string;
}> {
  const response = await fetch("/api/openapi/import-url", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ url }),
    signal,
  });
  const value: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const parsed = errorSchema.safeParse(value);
    throw new Error(parsed.success ? parsed.data.error : "The specification URL could not be loaded.");
  }
  const parsed = successSchema.safeParse(value);
  if (!parsed.success) throw new Error("The specification URL returned an invalid response.");
  return parsed.data.data;
}
