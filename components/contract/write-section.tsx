"use client";

import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import type { SavedContract } from "@/components/dashboard/types";
import { FunctionCard } from "./function-card";
import type { FunctionMeta } from "./types";

export function WriteSection({
  contract,
  writes,
}: {
  contract: SavedContract;
  writes: FunctionMeta[];
}) {
  if (writes.length === 0) {
    return (
      <Card>
        <CardContent className="py-10 text-center text-sm text-muted-foreground">
          This contract exposes no write functions.
        </CardContent>
      </Card>
    );
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="font-heading text-lg">Write functions</CardTitle>
        <CardDescription>
          State-changing calls — simulated first, then sent through your
          wallet. Drag backend response fields onto the inputs.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <Accordion type="multiple">
          {writes.map((meta) => (
            <AccordionItem key={meta.signature} value={meta.signature}>
              <AccordionTrigger className="font-mono text-sm">
                <span className="flex items-center gap-2">
                  {meta.fn.name}
                  {meta.payable ? (
                    <Badge variant="outline" className="text-[10px]">
                      payable
                    </Badge>
                  ) : null}
                </span>
              </AccordionTrigger>
              <AccordionContent>
                <FunctionCard contract={contract} meta={meta} />
              </AccordionContent>
            </AccordionItem>
          ))}
        </Accordion>
      </CardContent>
    </Card>
  );
}
