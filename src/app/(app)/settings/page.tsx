import type { Metadata } from "next";
import { LogOut } from "lucide-react";
import { requireUser } from "@/lib/auth";
import { logout } from "@/actions/auth";
import { Button } from "@/components/ui/button";
import { Card, PageHeader } from "@/components/ui/card";
import { AvatarForm, PasswordForm, ProfileForm } from "@/components/profile/profile-forms";
import { formatDate } from "@/lib/utils";
import { pendingEmailChange } from "@/lib/email-verification";
import { cookies } from "next/headers";
import { THEME_COOKIE, parseTheme } from "@/lib/theme";
import { ThemeControl } from "@/components/settings/theme-control";

export const metadata: Metadata = { title: "Settings" };

export default async function SettingsPage() {
  const user = await requireUser();
  const [pendingEmail, cookieStore] = await Promise.all([pendingEmailChange(user.id), cookies()]);
  const theme = parseTheme(cookieStore.get(THEME_COOKIE)?.value);
  return (
    <div className="max-w-2xl">
      <PageHeader title="Settings" description={`Member since ${formatDate(user.createdAt)}`} />
      <div className="space-y-6">
        <AvatarForm user={user} />
        <ProfileForm user={user} emailVerified={!!user.emailVerifiedAt} pendingEmail={pendingEmail} />
        <PasswordForm email={user.email} />
        <Card className="flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between sm:p-6">
          <div>
            <h2 className="font-medium">Appearance</h2>
            <p className="text-sm text-muted">Saved on this device.</p>
          </div>
          <ThemeControl initial={theme} />
        </Card>
        <Card className="flex flex-col gap-3 p-5 sm:flex-row sm:items-center sm:justify-between sm:p-6">
          <div>
            <h2 className="font-medium">Log out</h2>
            <p className="text-sm text-muted">End your session on this device.</p>
          </div>
          <form action={logout}>
            <Button type="submit" variant="secondary">
              <LogOut className="h-4 w-4" aria-hidden /> Log out
            </Button>
          </form>
        </Card>
      </div>
    </div>
  );
}
