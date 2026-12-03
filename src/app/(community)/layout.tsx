import { getCurrentUser } from "@/lib/auth";
import { Shell } from "@/components/shell/shell";

// Community pages are readable by anyone; signed-in users get the full app shell.
export default async function CommunityLayout({ children }: { children: React.ReactNode }) {
  const user = await getCurrentUser();
  return <Shell user={user}>{children}</Shell>;
}
