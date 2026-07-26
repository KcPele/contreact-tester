import { z } from "zod";
import { containsSecretLikeValue } from "../redaction";

const SAFE_ID = /^[A-Za-z0-9][A-Za-z0-9._:-]*$/;

export const analysisIdSchema = z.string().trim().min(1).max(128)
  .regex(SAFE_ID)
  .refine((value) => !containsSecretLikeValue(value), "Secret-like identifiers are not allowed.");
