"use client";

import { useQuery } from "@tanstack/react-query";
import { z } from "zod";

/**
 * The signed-in user's role, from the server.
 *
 * Role is read here rather than from local state because it decides what the UI
 * offers. A stale or edited local copy would show an admin control to someone
 * the server will refuse — a confusing failure instead of a hidden button.
 *
 * The UI gate is a courtesy, not the control: routes enforce the same rules.
 */

const responseSchema = z.object({
  ok: z.literal(true),
  data: z.object({
    userId: z.string(),
    teamId: z.string(),
    email: z.string(),
    name: z.string(),
    role: z.enum(["admin", "member"]),
  }),
});

export type CurrentUser = z.infer<typeof responseSchema>["data"];

export function useCurrentUser() {
  const query = useQuery({
    queryKey: ["current-user"],
    staleTime: 60_000,
    retry: false,
    queryFn: async (): Promise<CurrentUser | null> => {
      const response = await fetch("/api/auth/me");
      if (!response.ok) return null;
      const parsed = responseSchema.safeParse(await response.json());
      return parsed.success ? parsed.data.data : null;
    },
  });

  return {
    user: query.data ?? null,
    // Absent or still loading means the least privilege, never the most.
    role: query.data?.role ?? "member",
    isLoading: query.isLoading,
  };
}
