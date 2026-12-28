"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { ApiFailure } from "@/api/client";
import { requestPasswordReset, setSession, signIn } from "@/api/session";
import { Logo } from "./logo";
import { Button } from "./ui/button";
import { ErrorBanner } from "./ui/error-banner";
import { PasswordField } from "./ui/password-field";
import { TextField } from "./ui/text-field";

const schema = z.object({
  email: z.string().trim().pipe(z.email("Enter a valid email address.")),
  password: z.string().min(1, "Enter your password."),
});

const messageFor = (e: unknown): string =>
  e instanceof ApiFailure && e.status < 500 ? e.message : "Could not reach the server. Check your connection and try again.";

/** Signing in sets the session. The page around this form then redirects. */
export function LoginForm() {
  const client = useQueryClient();
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const { register, handleSubmit, formState, resetField, setFocus, trigger, getValues } = useForm({
    resolver: zodResolver(schema),
    defaultValues: { email: "", password: "" },
  });
  const { errors, isSubmitting } = formState;

  const submit = handleSubmit(async ({ email, password }) => {
    setError(null);
    setNotice(null);
    try {
      const session = await signIn(email, password);
      resetField("password");
      setSession(client, session);
    } catch (e) {
      resetField("password");
      setError(messageFor(e));
      setFocus("password");
    }
  });

  const forgotPassword = async () => {
    setError(null);
    setNotice(null);
    if (!(await trigger("email", { shouldFocus: true }))) return;
    try {
      await requestPasswordReset(getValues("email").trim());
      setNotice("If an account exists for this email, a reset link is on its way.");
    } catch (e) {
      setError(messageFor(e));
    }
  };

  return (
    <section className="w-full max-w-login rounded-xl border border-border bg-surface px-7 py-7">
      <div className="flex justify-center">
        <Logo large />
      </div>
      <h1 className="mt-7 text-center text-2xl font-semibold">Sign in to your workspace</h1>
      <p className="mt-1 text-center text-sm text-muted">Manage guarded AI support agents for your client stores.</p>

      {/* method=post keeps the password out of the URL if the form is sent before the page's script has loaded. */}
      <form method="post" noValidate onSubmit={submit} className="mt-6 space-y-5">
        {error && <ErrorBanner>{error}</ErrorBanner>}
        <p role="status" className="text-sm text-muted empty:hidden">
          {notice}
        </p>
        <TextField label="Work email" type="email" autoComplete="username" error={errors.email?.message} {...register("email")} />
        <PasswordField
          label="Password"
          autoComplete="current-password"
          disabled={isSubmitting}
          error={errors.password?.message}
          labelAction={
            <button type="button" onClick={forgotPassword} className="cursor-pointer rounded-md text-primary hover:underline">
              Forgot password?
            </button>
          }
          {...register("password")}
        />
        <Button type="submit" className="w-full" disabled={isSubmitting}>
          {isSubmitting ? "Signing in…" : "Sign in"}
        </Button>
      </form>
      <p className="mt-7 text-center text-sm text-muted">Protected by guarded session logging.</p>
    </section>
  );
}
