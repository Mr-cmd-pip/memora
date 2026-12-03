import Link from "next/link";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { Logo } from "@/components/logo";

export default async function AuthLayout({ children }: { children: React.ReactNode }) {
  if (await getCurrentUser()) redirect("/dashboard");
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center px-4 py-12">
      <Link href="/" className="mb-8" aria-label="Cardio home">
        <Logo className="text-lg" />
      </Link>
      <main id="main" tabIndex={-1} className="w-full max-w-sm outline-none">{children}</main>
    </div>
  );
}
