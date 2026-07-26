import { z } from "zod";

const text = z.string().trim().min(1).max(2_000);

export const supervisedAgentFinalOutputSchema = z.strictObject({
  summary: text,
  observations: z.array(text).max(20),
  recommendations: z.array(text).max(20),
  requiresReview: z.literal(true),
});

export type SupervisedAgentFinalOutput = z.infer<typeof supervisedAgentFinalOutputSchema>;

export const SUPERVISED_AGENT_FINAL_OUTPUT_JSON_SCHEMA = z.toJSONSchema(
  supervisedAgentFinalOutputSchema,
  { target: "draft-2020-12" }
) as Record<string, unknown>;
