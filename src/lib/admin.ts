/**
 * Administrators are configured by account ID in ADMIN_USER_IDS (comma-separated), set in the
 * deployment environment. Not by email: emails aren't verified and users can change theirs, so
 * anyone could claim an admin address. Find an account's ID with `npm run admin:id -- <email>`.
 * Administrators manage AI settings and moderate the community (reports, removals, featured picks).
 */
export function isAdmin(user: { id: string } | null | undefined) {
  if (!user?.id) return false;
  const ids = (process.env.ADMIN_USER_IDS ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  return ids.includes(user.id);
}
