import { z } from "zod";
import { isAddress } from "viem";
import { SUPPORTED_CHAIN_IDS } from "@/lib/chains";

export const contractFormSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "Give this contract a name.")
    .max(48, "Keep the name under 48 characters."),
  address: z
    .string()
    .trim()
    .refine((value) => isAddress(value), "Not a valid contract address."),
  chainId: z
    .number()
    .refine(
      (id): id is (typeof SUPPORTED_CHAIN_IDS)[number] =>
        SUPPORTED_CHAIN_IDS.includes(id as (typeof SUPPORTED_CHAIN_IDS)[number]),
      "Unsupported chain."
    ),
  abiText: z.string().trim().min(2, "Paste the contract ABI JSON."),
});

export type ContractFormValues = z.infer<typeof contractFormSchema>;
