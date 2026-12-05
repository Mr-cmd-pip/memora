import type { Metadata } from "next";
import { requireUser } from "@/lib/auth";
import { PageHeader } from "@/components/ui/card";
import { ScanWorkspace } from "@/components/scan/scan-workspace";

export const metadata: Metadata = { title: "Scan notes" };

export default async function ScanPage() {
  await requireUser("/scan");
  return (
    <div className="animate-fade-up">
      <PageHeader
        title="Scan notes"
        description="Photograph handwritten notes, textbook pages or a whiteboard, and turn them into editable notes, flashcards or a quiz. Photos are read on this server and never stored."
      />
      <ScanWorkspace />
    </div>
  );
}
