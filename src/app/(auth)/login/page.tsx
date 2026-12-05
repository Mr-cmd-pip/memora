import type { Metadata } from "next";
import { AuthForm } from "@/components/auth/auth-form";
import { safeNext } from "@/lib/utils";

export const metadata: Metadata = { title: "Log in" };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string; account?: string }> }) {
  const { next, account } = await searchParams;
  return (
    <AuthForm
      mode="login"
      next={next ? safeNext(next) : undefined}
      notice={account === "deleted" ? "Your account and all of its data have been deleted." : undefined}
    />
  );
}
