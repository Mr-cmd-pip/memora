"use client";

import Link from "next/link";
import { useActionState, useRef } from "react";
import { login, register, type AuthFormState } from "@/actions/auth";
import { Button } from "@/components/ui/button";
import { Field, FormError, Input } from "@/components/ui/field";
import { useFocusFirstError } from "@/lib/use-focus-first-error";

export function AuthForm({ mode, next, notice }: { mode: "login" | "register"; next?: string; notice?: string }) {
  const [state, action, pending] = useActionState<AuthFormState, FormData>(
    mode === "login" ? login : register,
    {},
  );
  const fe = state.fieldErrors ?? {};
  const formRef = useRef<HTMLFormElement>(null);
  useFocusFirstError(formRef, state);
  const isLogin = mode === "login";

  return (
    <div className="rounded-xl border border-line bg-surface p-6 shadow-md sm:p-8">
      <h1 className="text-2xl font-semibold">
        {isLogin ? "Welcome back" : "Create your account"}
      </h1>
      <p className="mt-1.5 text-muted">
        {isLogin ? "Log in to continue studying." : "Start organizing your notes and flashcards."}
      </p>

      {notice && (
        <p role="status" className="mt-4 rounded-lg border border-success/30 bg-success-soft px-3 py-2 text-sm text-success-ink">
          {notice}
        </p>
      )}

      <form ref={formRef} action={action} className="mt-6 space-y-4" noValidate>
        <FormError message={state.error} />
        {next && <input type="hidden" name="next" value={next} />}
        {!isLogin && (
          <Field label="Name" htmlFor="name" error={fe.name}>
            <Input
              id="name"
              name="name"
              autoComplete="name"
              defaultValue={state.values?.name}
              aria-invalid={!!fe.name}
              aria-describedby={fe.name ? "name-error" : undefined}
              required
            />
          </Field>
        )}
        {!isLogin && (
          <Field label="Username" htmlFor="username" error={fe.username} hint="Letters, numbers and underscores. Shown publicly.">
            <Input
              id="username"
              name="username"
              autoComplete="username"
              spellCheck={false}
              autoCapitalize="none"
              defaultValue={state.values?.username}
              aria-invalid={!!fe.username}
              aria-describedby={fe.username ? "username-error" : undefined}
              minLength={3}
              maxLength={20}
              required
            />
          </Field>
        )}
        <Field label="Email" htmlFor="email" error={fe.email}>
          <Input
            id="email"
            name="email"
            type="email"
            autoComplete="email"
            spellCheck={false}
            defaultValue={state.values?.email}
            aria-invalid={!!fe.email}
            aria-describedby={fe.email ? "email-error" : undefined}
            required
          />
        </Field>
        <Field
          label="Password"
          htmlFor="password"
          error={fe.password}
          hint={!isLogin ? "At least 8 characters." : undefined}
        >
          <Input
            id="password"
            name="password"
            type="password"
            autoComplete={isLogin ? "current-password" : "new-password"}
            aria-invalid={!!fe.password}
            aria-describedby={fe.password ? "password-error" : undefined}
            required
            minLength={isLogin ? undefined : 8}
          />
        </Field>
        {isLogin && (
          <p className="-mt-2 text-right text-sm">
            <Link href="/forgot-password" className="text-muted hover:text-ink hover:underline">
              Forgot your password?
            </Link>
          </p>
        )}
        <Button type="submit" className="w-full" loading={pending}>
          {isLogin ? "Log in" : "Create account"}
        </Button>
      </form>

      <p className="mt-6 text-center text-sm text-muted">
        {isLogin ? "New to Card.io? " : "Already have an account? "}
        <Link
          href={
            isLogin
              ? `/register${next ? `?next=${encodeURIComponent(next)}` : ""}`
              : `/login${next ? `?next=${encodeURIComponent(next)}` : ""}`
          }
          className="font-medium text-accent hover:underline"
        >
          {isLogin ? "Create an account" : "Log in"}
        </Link>
      </p>
    </div>
  );
}
