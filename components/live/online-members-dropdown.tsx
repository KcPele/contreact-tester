"use client";

import { useRouter } from "next/navigation";
import {
  Users,
  Crown,
  LogOut,
  UserMinus,
  UserPlus,
  ExternalLink,
  Radio,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { useLiveSessionStore } from "@/lib/stores/live-session-store";
import {
  inviteMember,
  requestJoin,
  leaveSession,
  kickMember,
} from "@/lib/live/session-actions";

/**
 * Navbar presence + live-session control: who is online, invite/request to
 * co-test, and manage the session you're in.
 */
export function OnlineMembersDropdown() {
  const router = useRouter();
  const myUserId = useLiveSessionStore((s) => s.myUserId);
  const roster = useLiveSessionStore((s) => s.roster);
  const session = useLiveSessionStore((s) => s.session);

  // Guests (no SSE hello) never see this control.
  if (!myUserId) return null;

  const others = roster.filter((m) => m.userId !== myUserId);
  const inSession = session !== null;
  const isOwner = session?.ownerId === myUserId;

  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button variant="ghost" size="icon" aria-label="Online members" className="relative">
          <Users />
          {inSession ? (
            <span className="absolute top-1 right-1 size-2 animate-pulse rounded-full bg-brass" />
          ) : others.length > 0 ? (
            <span className="absolute top-1 right-1 size-2 rounded-full bg-emerald-500" />
          ) : null}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-80 p-0">
        {session ? (
          <div className="flex flex-col gap-2 p-3">
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-1.5 text-sm font-medium">
                <Radio className="size-3.5 animate-pulse text-brass" />
                Live session
              </span>
              <Button variant="outline" size="xs" onClick={leaveSession}>
                <LogOut data-icon="inline-start" />
                {isOwner ? "End session" : "Leave"}
              </Button>
            </div>
            <ul className="flex flex-col gap-1">
              {session.members.map((member) => (
                <li
                  key={member.userId}
                  className="flex items-center justify-between rounded-md px-2 py-1.5 text-sm"
                >
                  <span className="flex items-center gap-1.5 truncate">
                    {member.name}
                    {member.userId === myUserId ? (
                      <span className="text-xs text-muted-foreground">(you)</span>
                    ) : null}
                    {member.userId === session.ownerId ? (
                      <Crown className="size-3 text-brass" />
                    ) : null}
                  </span>
                  {isOwner && member.userId !== myUserId ? (
                    <Button
                      variant="ghost"
                      size="icon-xs"
                      className="text-destructive"
                      title="Remove from session"
                      onClick={() => kickMember(member.userId, member.name)}
                    >
                      <UserMinus className="size-3.5" />
                    </Button>
                  ) : null}
                </li>
              ))}
            </ul>
            <p className="text-xs text-muted-foreground">
              Everything you and your teammates do — fields, panels, results —
              mirrors live. Your pre-session work is restorable on exit.
            </p>
            <Separator />
          </div>
        ) : null}

        <div className="flex flex-col gap-1 p-3">
          <span className="px-2 text-xs font-medium tracking-wide text-muted-foreground uppercase">
            Online now
          </span>
          {others.length === 0 ? (
            <p className="px-2 py-2 text-sm text-muted-foreground">
              No other team members online.
            </p>
          ) : (
            <ul className="flex flex-col gap-1">
              {others.map((member) => {
                const inMySession = session?.members.some(
                  (m) => m.userId === member.userId
                );
                const inAnotherSession =
                  member.sessionId !== null && member.sessionId !== session?.id;
                return (
                  <li
                    key={member.userId}
                    className="flex items-center justify-between gap-2 rounded-md px-2 py-1.5"
                  >
                    <div className="flex min-w-0 flex-col">
                      <span className="flex items-center gap-1.5 truncate text-sm">
                        <span className="size-1.5 shrink-0 rounded-full bg-emerald-500" />
                        {member.name}
                        {inMySession ? (
                          <Badge variant="outline" className="text-brass border-brass">
                            in session
                          </Badge>
                        ) : null}
                      </span>
                      {member.route ? (
                        <button
                          className="flex items-center gap-1 truncate pl-3 text-left text-xs text-muted-foreground hover:text-foreground hover:underline"
                          onClick={() => router.push(member.route!)}
                          title="Go to their page"
                        >
                          {member.route}
                          <ExternalLink className="size-2.5 shrink-0" />
                        </button>
                      ) : null}
                    </div>
                    {inMySession ? null : inAnotherSession ? (
                      !inSession ? (
                        <Button
                          variant="outline"
                          size="xs"
                          onClick={() => requestJoin(member.userId, member.name)}
                        >
                          <UserPlus data-icon="inline-start" />
                          Ask to join
                        </Button>
                      ) : (
                        <span className="text-xs text-muted-foreground">busy</span>
                      )
                    ) : (
                      <Button
                        variant="outline"
                        size="xs"
                        onClick={() => inviteMember(member.userId, member.name)}
                      >
                        <UserPlus data-icon="inline-start" />
                        Invite
                      </Button>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
}
