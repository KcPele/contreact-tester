"use client";

import { DataDrivenTestingManager } from "@/components/backend-tests/data-driven-testing-manager";
import { SuiteManager } from "@/components/backend-tests/test-suite-manager";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

export function TestingSuitesView({ backendId }: { backendId: string }) {
  return (
    <Tabs defaultValue="suites" className="flex flex-col gap-5">
      <TabsList className="w-full sm:w-fit">
        <TabsTrigger value="suites">Suites & bulk</TabsTrigger>
        <TabsTrigger value="data">Environments & data</TabsTrigger>
      </TabsList>
      <TabsContent value="suites">
        <SuiteManager backendId={backendId} />
      </TabsContent>
      <TabsContent value="data">
        <DataDrivenTestingManager backendId={backendId} />
      </TabsContent>
    </Tabs>
  );
}
