"use client";

import { ContractConsumersPanel } from "./contract-consumers-panel";
import { ContractDeprecationsPanel } from "./contract-deprecations-panel";
import { ContractDriftPanel } from "./contract-drift-panel";
import { ContractTrafficPanel } from "./contract-traffic-panel";
import { useApiContracts } from "./use-api-contracts";

/**
 * The provider side of an API contract.
 *
 * Ordered by the question people arrive with: *can I ship this?* Consumers and
 * the deploy verdict lead, the change list explains it, deprecations record what
 * was promised, and traffic recording is last because it is the setup step you
 * do once.
 */
export function ApiContractsView({ backendId }: { backendId: string }) {
  const contracts = useApiContracts(backendId);

  return (
    <section className="flex min-w-0 flex-col gap-4" aria-labelledby="api-contracts-title">
      <div>
        <h2 id="api-contracts-title" className="font-heading text-xl font-semibold">
          API contracts
        </h2>
        <p className="mt-1 max-w-3xl text-sm text-muted-foreground">
          A schema says which shapes are legal. A contract says which shapes somebody relies on —
          and you can break the second without breaking the first. This is what stands between a
          valid change and a broken consumer.
        </p>
      </div>

      <ContractConsumersPanel
        contracts={contracts.contracts}
        decision={contracts.deployment}
        onRemove={contracts.removeContract}
      />

      <ContractDriftPanel
        report={contracts.baseline}
        baselineName={contracts.baselineName}
        error={contracts.baselineError}
        onCompare={(file) => void contracts.compareAgainst(file)}
        currentVersion={contracts.currentVersion}
        onCurrentVersionChange={contracts.setCurrentVersion}
        proposal={contracts.versionProposal}
        policyIssues={contracts.policyIssues}
      />

      <ContractDeprecationsPanel
        operationKeys={contracts.operationKeys}
        deprecations={contracts.deprecations}
        canDeprecate={contracts.ability.can("deprecate", "Deprecation")}
        onDeprecate={contracts.deprecate}
        onWithdraw={contracts.withdrawDeprecation}
      />

      <ContractTrafficPanel
        recording={contracts.recording}
        onRecordingChange={contracts.setRecording}
        samples={contracts.samples}
        onClear={contracts.clearTraffic}
        consumerName={contracts.consumerName}
        onConsumerNameChange={contracts.setConsumerName}
        onRecordConsumer={contracts.recordConsumer}
      />
    </section>
  );
}
