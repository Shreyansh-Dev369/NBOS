"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { ArrowLeft, Lock, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { FormField, Input } from "@/components/ui/form-field";
import { NbosWordmark } from "@/components/ui/nbos-mark";
import { ErrorState } from "@/components/ui/state-view";
import { ApiClientError, apiFetch } from "@/lib/api-client";
import { useAuth } from "@/lib/auth-context";
import type { AuthSessionResponse } from "@/lib/types";

export default function LoginPage() {
  const router = useRouter();
  const { applyAuthSession } = useAuth();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const session = await apiFetch<AuthSessionResponse>("/api/v1/auth/login", {
        method: "POST",
        body: JSON.stringify({ email, password }),
      });
      applyAuthSession(session);
      router.push(session.memberships.length > 0 ? "/app" : "/onboarding");
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? err.message
          : "Unable to sign in right now."
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[var(--nbos-bg-canvas)] lg:grid lg:grid-cols-12">
      {/* Left Architectural Brand Panel */}
      <aside className="hidden flex-col justify-between bg-[var(--nbos-shell-bg)] p-10 text-[var(--nbos-shell-ink)] lg:col-span-5 lg:flex xl:p-14">
        <div className="space-y-8">
          <Link href="/" className="inline-block">
            <NbosWordmark size={28} inverted showSubtitle />
          </Link>
          <div className="space-y-4 pt-6">
            <p className="nbos-mono text-xs uppercase tracking-[0.08em] text-[var(--nbos-accent-muted)]">
              MULTI-TENANT WORKSPACE ACCESS
            </p>
            <h2 className="text-3xl font-extrabold leading-[1.12] tracking-[-0.03em]">
              One operating system for your entire business.
            </h2>
            <p className="max-w-md text-sm leading-relaxed text-[var(--nbos-shell-muted)]">
              Sign in to access your organization&apos;s CRM, ERP Core, Finance,
              Projects, Shared Tasks, and governed AI workspace.
            </p>
          </div>
        </div>

        <div className="space-y-3 border-t border-[var(--nbos-shell-border)] pt-6 text-xs text-[var(--nbos-shell-muted)]">
          <div className="flex items-center gap-2.5">
            <Lock className="h-4 w-4 text-[var(--nbos-accent-muted)]" />
            <span>Argon2id credentials · Rotating session verification</span>
          </div>
          <div className="flex items-center gap-2.5">
            <ShieldCheck className="h-4 w-4 text-[var(--nbos-accent-muted)]" />
            <span>Server-resolved tenant boundaries & RBAC enforcement</span>
          </div>
        </div>
      </aside>

      {/* Right Authentication Form */}
      <main className="flex min-h-screen flex-col justify-center px-4 py-10 sm:px-8 lg:col-span-7">
        <div className="mx-auto w-full max-w-md">
          <div className="mb-8 flex items-center justify-between">
            <Link href="/" className="lg:hidden">
              <NbosWordmark size={24} />
            </Link>
            <Link
              href="/"
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--nbos-ink-secondary)] hover:text-[var(--nbos-ink-primary)]"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Back to home
            </Link>
          </div>

          <div className="rounded-[var(--nbos-radius-xl)] border border-[var(--nbos-border-strong)] bg-[var(--nbos-surface-1)] p-7 shadow-[var(--nbos-shadow-card)] sm:p-9">
            <div className="mb-6 space-y-1.5">
              <h1 className="text-2xl font-extrabold tracking-[-0.02em] text-[var(--nbos-ink-primary)]">
                Sign in
              </h1>
              <p className="text-xs text-[var(--nbos-ink-muted)]">
                Access your private business workspace.
              </p>
            </div>

            {error && (
              <div className="mb-5">
                <ErrorState title="Sign in failed" message={error} />
              </div>
            )}

            <form onSubmit={(e) => void onSubmit(e)} className="space-y-4">
              <FormField label="Work Email" htmlFor="login-email" required>
                <Input
                  id="login-email"
                  type="email"
                  autoComplete="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@company.com"
                />
              </FormField>

              <FormField label="Password" htmlFor="login-password" required>
                <Input
                  id="login-password"
                  type="password"
                  autoComplete="current-password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />
              </FormField>

              <Button
                type="submit"
                size="lg"
                className="w-full"
                loading={submitting}
              >
                Sign in to workspace
              </Button>
            </form>

            <p className="mt-6 border-t border-[var(--nbos-border-subtle)] pt-4 text-xs text-[var(--nbos-ink-muted)]">
              New organization?{" "}
              <Link
                href="/register"
                className="font-semibold text-[var(--nbos-accent)] hover:underline"
              >
                Create an NBOS account
              </Link>
            </p>
          </div>
        </div>
      </main>
    </div>
  );
}
