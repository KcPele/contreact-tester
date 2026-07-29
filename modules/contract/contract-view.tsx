"use client";

import { useCallback } from "react";
import Link from "next/link";
import {
  DndContext,
  DragOverlay,
  PointerSensor,
  pointerWithin,
  useSensor,
  useSensors,
  type CollisionDetection,
} from "@dnd-kit/core";
import { ArrowLeft, FileQuestion, Server } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { CopyButton } from "@/components/shared/copy-button";
import { BackendPanel } from "@/modules/backend-panel/backend-panel";
import { FloatableCard } from "@/modules/panels/floatable-card";
import { OpenContractMenu } from "@/modules/panels/open-contract-menu";
import { CallAsWalletToggle } from "./call-as-wallet-toggle";
import { PanelHost } from "@/modules/panels/panel-host";
import { CHAINS } from "@/lib/chains";
import { useContractsStore } from "@/lib/stores/contracts-store";
import { useContractTestsStore } from "@/lib/stores/contract-tests-store";
import { usePanelsStore, useBackendPlacement } from "@/lib/stores/panels-store";
import { useHydrated } from "@/lib/hooks/use-hydrated";
import { useContractFns } from "./hooks/use-contract-fns";
import { useDragMapping } from "./hooks/use-drag-mapping";
import { ReadSection } from "./read-section";
import { TestsSection } from "./tests-section";
import { WriteSection } from "./write-section";
import type { SavedContract } from "@/modules/dashboard/types";
import type { DropData } from "@/components/shared/dnd-wrappers";

export function ContractView({ id }: { id: string }) {
  const hydrated = useHydrated();
  const contract = useContractsStore((s) =>
    s.contracts.find((c) => c.id === id)
  );

  if (!hydrated) {
    return (
      <div className="mx-auto flex max-w-screen-2xl flex-col gap-6 px-8 py-10">
        <Skeleton className="h-24" />
        <Skeleton className="h-96" />
      </div>
    );
  }

  if (!contract) {
    return (
      <div className="mx-auto max-w-screen-2xl px-8 py-20">
        <Empty>
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <FileQuestion />
            </EmptyMedia>
            <EmptyTitle className="font-heading text-xl">
              Contract not found
            </EmptyTitle>
            <EmptyDescription>
              It may have been removed from the registry.
            </EmptyDescription>
          </EmptyHeader>
          <Button asChild variant="outline">
            <Link href="/dashboard">
              <ArrowLeft data-icon="inline-start" />
              Back to registry
            </Link>
          </Button>
        </Empty>
      </div>
    );
  }

  return <LoadedContractView contract={contract} />;
}

function LoadedContractView({ contract }: { contract: SavedContract }) {
  const { reads, autoReads, writes } = useContractFns(contract.abi);
  const drag = useDragMapping();
  const { docked, minimized } = useBackendPlacement();
  const showDockedBackend = docked && !minimized;
  const testCount = useContractTestsStore((s) =>
    s.testCases.reduce(
      (count, testCase) =>
        testCase.contractId === contract.id ? count + 1 : count,
      0
    )
  );

  // A small movement threshold so clicks on draggable leaves (e.g. the auth
  // form's token-path picker) don't start drags.
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } })
  );

  // Stacked panels: among hits under the pointer, only accept droppables in
  // the top-most panel (page content counts as z 0).
  const collisionDetection: CollisionDetection = useCallback((args) => {
    const hits = pointerWithin(args);
    if (hits.length <= 1) return hits;
    const { panels } = usePanelsStore.getState();
    const zOf = (collision: (typeof hits)[number]) => {
      const data = collision.data?.droppableContainer?.data?.current as
        | DropData
        | undefined;
      return data?.panelId ? (panels[data.panelId]?.z ?? 0) : 0;
    };
    const topZ = Math.max(...hits.map(zOf));
    return hits.filter((hit) => zOf(hit) === topZ);
  }, []);

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={collisionDetection}
      onDragStart={drag.onDragStart}
      onDragEnd={drag.onDragEnd}
    >
      <div className="mx-auto max-w-screen-2xl px-8 py-10">
        <div className="flex items-start justify-between gap-6 border-b pb-6">
          <div className="flex flex-col gap-2">
            <Link
              href="/dashboard"
              className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground"
            >
              <ArrowLeft className="size-3" />
              Registry
            </Link>
            <h1 className="font-heading text-4xl font-semibold">
              {contract.name}
            </h1>
            <div className="flex items-center gap-2">
              <a
                href={CHAINS[contract.chainId].explorerAddressUrl(
                  contract.address
                )}
                target="_blank"
                rel="noreferrer"
                className="font-mono text-xs text-muted-foreground underline-offset-4 hover:underline"
              >
                {contract.address}
              </a>
              <CopyButton value={contract.address} />
              <Badge variant="outline">{CHAINS[contract.chainId].label}</Badge>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <CallAsWalletToggle />
            <OpenContractMenu currentContractId={contract.id} />
            {!showDockedBackend ? <RestoreBackendButton /> : null}
          </div>
        </div>

        <div
          className={
            showDockedBackend
              ? "grid grid-cols-[1fr_minmax(360px,420px)] gap-8 pt-8"
              : "grid grid-cols-1 pt-8"
          }
        >
          <Tabs defaultValue="read">
            <TabsList>
              <TabsTrigger value="read">
                Read ({autoReads.length + reads.length})
              </TabsTrigger>
              <TabsTrigger value="write">Write ({writes.length})</TabsTrigger>
              <TabsTrigger value="tests">Tests ({testCount})</TabsTrigger>
            </TabsList>
            <TabsContent value="read" className="pt-4">
              <ReadSection
                contract={contract}
                autoReads={autoReads}
                reads={reads}
                floatable
              />
            </TabsContent>
            <TabsContent value="write" className="pt-4">
              <FloatableCard
                kind="write"
                contractId={contract.id}
                label="Write functions"
              >
                <WriteSection contract={contract} writes={writes} />
              </FloatableCard>
            </TabsContent>
            <TabsContent value="tests" className="pt-4">
              <TestsSection contract={contract} />
            </TabsContent>
          </Tabs>

          {showDockedBackend ? <BackendPanel contractId={contract.id} /> : null}
        </div>
      </div>

      <PanelHost contractId={contract.id} />

      <DragOverlay dropAnimation={null}>
        {drag.activeDrag ? (
          <Badge className="border-brass bg-brass text-brass-foreground shadow-md">
            {drag.activeDrag.source.path || "value"}
          </Badge>
        ) : null}
      </DragOverlay>
    </DndContext>
  );
}

/** Shown when the backend panel is floating or minimized. */
function RestoreBackendButton() {
  const { docked, minimized } = useBackendPlacement();
  const setBackendDocked = usePanelsStore((s) => s.setBackendDocked);
  const setMinimized = usePanelsStore((s) => s.setMinimized);
  const bringToFront = usePanelsStore((s) => s.bringToFront);

  return (
    <Button
      variant="outline"
      onClick={() => {
        if (docked && minimized) {
          setMinimized("backend", false);
        } else if (minimized) {
          setMinimized("backend", false);
          bringToFront("backend");
        } else {
          setBackendDocked(true);
        }
      }}
    >
      <Server data-icon="inline-start" />
      {minimized ? "Show backend" : "Dock backend"}
    </Button>
  );
}
