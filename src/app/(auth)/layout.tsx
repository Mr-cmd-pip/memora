import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { AuthFrame } from "@/components/auth/auth-frame";

export default async function AuthLayout({ children }: { children: React.ReactNode }) {
  if (await getCurrentUser()) redirect("/dashboard");
  return <AuthFrame>{children}</AuthFrame>;
}
