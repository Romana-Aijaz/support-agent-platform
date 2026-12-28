"use client";

import { useQuery } from "@tanstack/react-query";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect } from "react";
import { sessionQuery } from "@/api/session";
import { LoginForm } from "@/components/login-form";
import { safeReturnPath } from "@/lib/return-to";

export function LoginScreen() {
  const router = useRouter();
  const target = safeReturnPath(useSearchParams().get("next"));
  const { data: session, isPending } = useQuery(sessionQuery);

  useEffect(() => {
    if (session) router.replace(target);
  }, [session, target, router]);

  return <main className="flex min-h-dvh items-center justify-center px-4 py-8">{!isPending && !session && <LoginForm />}</main>;
}
