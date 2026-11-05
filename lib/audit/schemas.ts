import { z } from "zod";

export const scanTargetSchema = z.object({
  endpointId: z.string().max(200).optional(),
  name: z.string().max(200).optional(),
  method: z.enum(["GET", "POST", "PUT", "PATCH", "DELETE", "HEAD", "OPTIONS"]),
  url: z.url({ protocol: /^https?$/ }).max(2_048),
  headers: z.record(z.string().max(200), z.string().max(8_192)).optional(),
});

export const backendScanRequestSchema = z.object({
  name: z.string().min(1).max(120),
  subject: z.string().min(1).max(2_048),
  targets: z.array(scanTargetSchema).min(1).max(100),
  checkIds: z.array(z.string().max(60)).max(30).optional(),
  /** The operator states they are authorised to test the target. */
  authorized: z.literal(true),
});

export type BackendScanRequest = z.infer<typeof backendScanRequestSchema>;

export const frontendAuditRequestSchema = z.object({
  url: z.url({ protocol: /^https?$/ }).max(2_048),
  authorized: z.literal(true),
});
