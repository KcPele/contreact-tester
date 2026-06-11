"use client";

import { useContractFns } from "@/components/contract/hooks/use-contract-fns";
import {
  ContractStateCard,
  ReadFnsCard,
} from "@/components/contract/read-section";
import { WriteSection } from "@/components/contract/write-section";
import type { SavedContract } from "@/components/dashboard/types";

/** A contract's State / Read / Write card, detached into a floating panel. */
export function SectionPanel({
  contract,
  kind,
}: {
  contract: SavedContract;
  kind: "state" | "read" | "write";
}) {
  const { reads, autoReads, writes } = useContractFns(contract.abi);

  if (kind === "state") {
    return <ContractStateCard contract={contract} autoReads={autoReads} />;
  }
  if (kind === "read") {
    return <ReadFnsCard contract={contract} reads={reads} />;
  }
  return <WriteSection contract={contract} writes={writes} />;
}
