"use client";

import { useState } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Field, FieldLabel, FieldError, FieldDescription } from "@/components/ui/field";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { AuthLayout } from "@/components/auth/auth-layout";
import { Spinner } from "@/components/ui/spinner";

export default function SignupPage() {
  const [mode, setMode] = useState<"join" | "create">("join");
  const [name, setName] = useState("");
  const [teamName, setTeamName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [inviteCode, setInviteCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);

    try {
      const res = await fetch("/api/auth/signup", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          name,
          teamName: mode === "create" ? teamName : undefined,
          email,
          password,
          inviteCode,
        }),
      });

      const data = await res.json();

      if (!data.ok) {
        setError(data.error);
        return;
      }

      window.location.assign("/dashboard");
    } catch {
      setError("Something went wrong. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthLayout
      title="Get started"
      description="Create a team or join an existing one"
    >
      <Tabs value={mode} onValueChange={(v) => { setMode(v as typeof mode); setError(null); }} className="w-full">
        <TabsList className="w-full">
          <TabsTrigger value="join" className="flex-1">Join a team</TabsTrigger>
          <TabsTrigger value="create" className="flex-1">Create a team</TabsTrigger>
        </TabsList>

        <TabsContent value="join" className="pt-4">
          <form onSubmit={onSubmit} className="flex flex-col gap-4">
            <Field>
              <FieldLabel htmlFor="name">Your name</FieldLabel>
              <Input
                id="name"
                placeholder="Alice"
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
              />
            </Field>
            <Field>
              <FieldLabel htmlFor="email">Email</FieldLabel>
              <Input
                id="email"
                type="email"
                placeholder="you@example.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
              />
            </Field>
            <Field>
              <FieldLabel htmlFor="password">Password</FieldLabel>
              <Input
                id="password"
                type="password"
                placeholder="Minimum 8 characters"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                minLength={8}
              />
            </Field>
            <Field>
              <FieldLabel htmlFor="inviteCode">Team invite code</FieldLabel>
              <Input
                id="inviteCode"
                placeholder="Paste the code from your team admin"
                value={inviteCode}
                onChange={(e) => setInviteCode(e.target.value)}
                required
              />
              <FieldDescription>
                Ask your team admin for the invite code.
              </FieldDescription>
            </Field>
            {error ? <FieldError>{error}</FieldError> : null}
            <Button type="submit" className="w-full" disabled={busy}>
              {busy ? <Spinner data-icon="inline-start" /> : null}
              Join team
            </Button>
          </form>
        </TabsContent>

        <TabsContent value="create" className="pt-4">
          <form onSubmit={onSubmit} className="flex flex-col gap-4">
            <Field>
              <FieldLabel htmlFor="name">Your name</FieldLabel>
              <Input
                id="name"
                placeholder="Alice"
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
              />
            </Field>
            <Field>
              <FieldLabel htmlFor="teamName">Team name</FieldLabel>
              <Input
                id="teamName"
                placeholder="My Team"
                value={teamName}
                onChange={(e) => setTeamName(e.target.value)}
                required
              />
            </Field>
            <Field>
              <FieldLabel htmlFor="email">Email</FieldLabel>
              <Input
                id="email"
                type="email"
                placeholder="you@example.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
              />
            </Field>
            <Field>
              <FieldLabel htmlFor="password">Password</FieldLabel>
              <Input
                id="password"
                type="password"
                placeholder="Minimum 8 characters"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                minLength={8}
              />
            </Field>
            <Field>
              <FieldLabel htmlFor="inviteCode">Platform invite code</FieldLabel>
              <Input
                id="inviteCode"
                placeholder="Your platform access code"
                value={inviteCode}
                onChange={(e) => setInviteCode(e.target.value)}
                required
              />
              <FieldDescription>
                This code is provided by your platform administrator.
              </FieldDescription>
            </Field>
            {error ? <FieldError>{error}</FieldError> : null}
            <Button type="submit" className="w-full" disabled={busy}>
              {busy ? <Spinner data-icon="inline-start" /> : null}
              Create team
            </Button>
          </form>
        </TabsContent>
      </Tabs>

      <p className="text-center text-sm text-muted-foreground mt-4">
        Already have an account?{" "}
        <Link href="/login" className="text-foreground underline-offset-4 hover:underline">
          Sign in
        </Link>
      </p>
    </AuthLayout>
  );
}
