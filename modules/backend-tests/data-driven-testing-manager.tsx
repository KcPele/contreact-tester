"use client";

import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { TestDataTableManager } from "./test-data-table-manager";
import { TestEnvironmentManager } from "./test-environment-manager";

/** Cohesive Wave 3 entry point for placement in the Testing workspace. */
export function DataDrivenTestingManager({ backendId }: { backendId: string }) {
  return (
    <Tabs defaultValue="environments" className="flex flex-col gap-4">
      <TabsList className="w-full sm:w-fit">
        <TabsTrigger value="environments">Environments</TabsTrigger>
        <TabsTrigger value="data-tables">Data tables</TabsTrigger>
      </TabsList>
      <TabsContent value="environments"><TestEnvironmentManager backendId={backendId} /></TabsContent>
      <TabsContent value="data-tables"><TestDataTableManager backendId={backendId} /></TabsContent>
    </Tabs>
  );
}
