"use client";

import { useMemo, useState } from "react";
import { toast } from "sonner";
import { useApiTestsStore } from "@/lib/stores/api-tests-store";
import { useAuthStore } from "@/lib/stores/auth-store";
import { useEndpointsStore } from "@/lib/stores/endpoints-store";
import { useTestWorkflowsStore } from "@/lib/stores/test-workflows-store";
import {
  describeSequence,
  generateStatefulSequences,
  type StatefulSequencePlan,
} from "@/lib/testing/generation/stateful-sequences";
import type { WorkflowReferenceCatalog } from "@/lib/testing/workflow-definitions";

/**
 * Turns detected resources into real cases and a real workflow.
 *
 * The generated ids are only a plan: the stores mint their own, so cases are
 * created first and the workflow is built from the ids the store returned. A
 * workflow referencing an id that was never created would be pruned on the next
 * reconcile and vanish without explanation.
 */
export function useStatefulSequences(backendId: string, catalog: WorkflowReferenceCatalog) {
  const defaultProfileId = useAuthStore((state) => state.defaultProfileId);
  const allEndpoints = useEndpointsStore((state) => state.endpoints);
  const addTestCase = useApiTestsStore((state) => state.addTestCase);
  const addWorkflow = useTestWorkflowsStore((state) => state.addWorkflow);
  const [open, setOpen] = useState(false);
  const [creating, setCreating] = useState<string | undefined>(undefined);

  const endpoints = useMemo(
    () =>
      allEndpoints.filter(
        (endpoint) => (endpoint.backendId ?? defaultProfileId) === backendId
      ),
    [allEndpoints, backendId, defaultProfileId]
  );

  const generated = useMemo(
    () => generateStatefulSequences({ backendId, endpoints }),
    [backendId, endpoints]
  );

  const create = (plan: StatefulSequencePlan): boolean => {
    setCreating(plan.resource.collectionPath);
    try {
      const idByPlanId = new Map<string, string>();
      for (const testCase of plan.testCases) {
        idByPlanId.set(
          testCase.id,
          addTestCase({
            endpointId: testCase.endpointId,
            name: testCase.name,
            ...(testCase.description ? { description: testCase.description } : {}),
            enabled: testCase.enabled,
            requestVariant: testCase.requestVariant,
            ...(testCase.requestMutationPlan
              ? { requestMutationPlan: testCase.requestMutationPlan }
              : {}),
            assertions: testCase.assertions,
            source: testCase.source,
          })
        );
      }
      const steps = plan.workflow.steps.map((step) => ({
        ...step,
        testCaseId: idByPlanId.get(step.testCaseId) ?? step.testCaseId,
      }));
      const workflowId = addWorkflow(
        {
          backendId,
          name: plan.workflow.name,
          description: plan.workflow.description,
          enabled: plan.workflow.enabled,
          stopOnFailure: plan.workflow.stopOnFailure,
          steps,
        },
        {
          ...catalog,
          // The cases were just created, so the catalog snapshot this component
          // rendered with does not know about them yet.
          testCaseIds: new Set([...catalog.testCaseIds, ...idByPlanId.values()]),
        }
      );
      if (!workflowId) {
        toast.error("The generated workflow was rejected. Nothing was linked.");
        return false;
      }
      toast.success(
        `Created “${plan.workflow.name}” with ${plan.testCases.length} case${plan.testCases.length === 1 ? "" : "s"}`
      );
      return true;
    } finally {
      setCreating(undefined);
    }
  };

  return {
    open,
    setOpen,
    creating,
    plans: generated.plans,
    skipped: generated.skipped,
    describe: describeSequence,
    create,
  };
}
