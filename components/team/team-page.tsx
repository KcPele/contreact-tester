"use client";

import { useCallback, useEffect, useState } from "react";
import {
  Copy,
  RefreshCw,
  Trash2,
  KeyRound,
  ShieldCheck,
  ShieldMinus,
  ShieldPlus,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { toast } from "sonner";
import { ResetPasswordDialog } from "./reset-password-dialog";
import { ChangePasswordDialog } from "./change-password-dialog";

type TeamUser = {
  id: string;
  email: string;
  name: string;
  role: string;
  createdAt: number;
};

type Me = {
  userId: string;
  teamId: string;
  email: string;
  role: string;
};

export function TeamPage() {
  const [users, setUsers] = useState<TeamUser[]>([]);
  const [me, setMe] = useState<Me | null>(null);
  const [teamName, setTeamName] = useState<string>("");
  const [inviteCode, setInviteCode] = useState<string>("");
  const [resetTarget, setResetTarget] = useState<TeamUser | null>(null);
  const [removeTarget, setRemoveTarget] = useState<TeamUser | null>(null);
  const [changePasswordOpen, setChangePasswordOpen] = useState(false);

  const load = useCallback(async () => {
    try {
      const [usersRes, meRes, teamRes] = await Promise.all([
        fetch("/api/users"),
        fetch("/api/auth/me"),
        fetch("/api/team"),
      ]);
      const usersData = await usersRes.json();
      const meData = await meRes.json();
      const teamData = await teamRes.json();
      if (usersData.ok) setUsers(usersData.data);
      if (meData.ok) setMe(meData.data);
      if (teamData.ok) {
        setTeamName(teamData.data.name);
        setInviteCode(teamData.data.inviteCode);
      }
    } catch {
      toast.error("Failed to load team settings");
    }
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load();
  }, [load]);

  async function copyInvite() {
    if (!inviteCode) return;
    await navigator.clipboard.writeText(inviteCode);
    toast.success("Invite code copied");
  }

  async function regenerateInvite() {
    const res = await fetch("/api/team/regenerate-invite", { method: "POST" });
    const data = await res.json();
    if (data.ok) {
      setInviteCode(data.data.inviteCode);
      toast.success("Invite code regenerated — the old code no longer works");
    } else {
      toast.error(data.error ?? "Failed to regenerate invite code");
    }
  }

  async function confirmRemove() {
    if (!removeTarget) return;
    const res = await fetch(`/api/users/${removeTarget.id}`, {
      method: "DELETE",
    });
    const data = await res.json();
    if (data.ok) {
      setUsers((u) => u.filter((user) => user.id !== removeTarget.id));
      toast.success(`${removeTarget.name} removed from the team`);
    } else {
      toast.error(data.error ?? "Failed to remove user");
    }
    setRemoveTarget(null);
  }

  async function setRole(user: TeamUser, role: "admin" | "member") {
    const res = await fetch(`/api/users/${user.id}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ role }),
    });
    const data = await res.json();
    if (data.ok) {
      setUsers((u) =>
        u.map((existing) =>
          existing.id === user.id ? { ...existing, role } : existing
        )
      );
      toast.success(`${user.name} is now ${role === "admin" ? "an admin" : "a member"}`);
    } else {
      toast.error(data.error ?? "Failed to change role");
    }
  }

  const isAdmin = me?.role === "admin";

  return (
    <div className="mx-auto max-w-2xl px-8 py-10">
      <h1 className="font-heading text-3xl font-semibold mb-1">
        Team settings
      </h1>
      <p className="mb-6 text-sm text-muted-foreground">
        {teamName ? `Workspace: ${teamName}` : " "}
      </p>

      <Card className="mb-6">
        <CardHeader>
          <CardTitle className="text-lg">Invite code</CardTitle>
          <CardDescription>
            Share this code with new team members so they can join.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="flex items-center gap-2">
            <code className="flex-1 rounded-md border bg-muted px-3 py-2 font-mono text-sm">
              {inviteCode || "Loading..."}
            </code>
            <Button
              variant="outline"
              size="icon"
              onClick={copyInvite}
              title="Copy invite code"
            >
              <Copy className="size-4" />
            </Button>
            {isAdmin ? (
              <Button
                variant="outline"
                size="icon"
                onClick={regenerateInvite}
                title="Regenerate (invalidates the current code)"
              >
                <RefreshCw className="size-4" />
              </Button>
            ) : null}
          </div>
        </CardContent>
      </Card>

      <Card className="mb-6">
        <CardHeader>
          <CardTitle className="text-lg">Team members</CardTitle>
          {isAdmin ? (
            <CardDescription>
              Admins can promote or demote members, reset passwords, and
              remove accounts.
            </CardDescription>
          ) : null}
        </CardHeader>
        <CardContent>
          <ul className="flex flex-col gap-3">
            {users.map((user) => {
              const isSelf = user.id === me?.userId;
              return (
                <li
                  key={user.id}
                  className="flex items-center justify-between rounded-md border px-3 py-2"
                >
                  <div className="flex items-center gap-3">
                    <div className="flex flex-col">
                      <span className="text-sm font-medium">
                        {user.name}
                        {isSelf ? (
                          <span className="ml-1.5 text-xs text-muted-foreground">
                            (you)
                          </span>
                        ) : null}
                      </span>
                      <span className="text-xs text-muted-foreground">
                        {user.email}
                      </span>
                    </div>
                    {user.role === "admin" ? (
                      <Badge variant="outline" className="text-brass border-brass">
                        <ShieldCheck className="size-3" /> admin
                      </Badge>
                    ) : null}
                  </div>
                  <div className="flex items-center gap-1">
                    {isAdmin ? (
                      <>
                        {!isSelf ? (
                          user.role === "admin" ? (
                            <Button
                              variant="ghost"
                              size="icon-xs"
                              onClick={() => setRole(user, "member")}
                              title="Demote to member"
                            >
                              <ShieldMinus className="size-3.5" />
                            </Button>
                          ) : (
                            <Button
                              variant="ghost"
                              size="icon-xs"
                              onClick={() => setRole(user, "admin")}
                              title="Promote to admin"
                            >
                              <ShieldPlus className="size-3.5" />
                            </Button>
                          )
                        ) : null}
                        <Button
                          variant="ghost"
                          size="icon-xs"
                          onClick={() => setResetTarget(user)}
                          title="Reset password"
                        >
                          <KeyRound className="size-3.5" />
                        </Button>
                        {!isSelf ? (
                          <Button
                            variant="ghost"
                            size="icon-xs"
                            className="text-destructive"
                            onClick={() => setRemoveTarget(user)}
                            title="Remove from team"
                          >
                            <Trash2 className="size-3.5" />
                          </Button>
                        ) : null}
                      </>
                    ) : null}
                  </div>
                </li>
              );
            })}
          </ul>
        </CardContent>
      </Card>

      <Button variant="outline" onClick={() => setChangePasswordOpen(true)}>
        Change my password
      </Button>

      {resetTarget ? (
        <ResetPasswordDialog
          user={resetTarget}
          open={!!resetTarget}
          onOpenChange={(open) => {
            if (!open) setResetTarget(null);
          }}
          onDone={() => {
            setResetTarget(null);
            toast.success("Password reset — their other sessions were signed out");
          }}
        />
      ) : null}

      <Dialog
        open={!!removeTarget}
        onOpenChange={(open) => {
          if (!open) setRemoveTarget(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="font-heading">Remove team member</DialogTitle>
            <DialogDescription>
              Remove {removeTarget?.name} ({removeTarget?.email}) from the
              team? They lose access immediately and will need an invite code
              to rejoin.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setRemoveTarget(null)}>
              Cancel
            </Button>
            <Button variant="destructive" onClick={confirmRemove}>
              Remove
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ChangePasswordDialog
        open={changePasswordOpen}
        onOpenChange={setChangePasswordOpen}
      />
    </div>
  );
}
