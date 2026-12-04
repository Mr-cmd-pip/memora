import { EyeOff, Globe, Link2 } from "lucide-react";
import { Badge } from "@/components/ui/card";

/** The owner's view of who can see an item. Renders nothing for private items. */
export function VisibilityBadge({ visibility, removed, className }: { visibility: string; removed?: boolean; className?: string }) {
  if (removed)
    return (
      <Badge tone="danger" className={className}>
        <EyeOff className="h-3 w-3" aria-hidden /> Removed
      </Badge>
    );
  if (visibility === "PUBLIC")
    return (
      <Badge tone="success" className={className}>
        <Globe className="h-3 w-3" aria-hidden /> Public
      </Badge>
    );
  if (visibility === "UNLISTED")
    return (
      <Badge className={className}>
        <Link2 className="h-3 w-3" aria-hidden /> Unlisted
      </Badge>
    );
  return null;
}
