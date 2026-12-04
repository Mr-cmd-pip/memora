"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { Flag } from "lucide-react";
import { reportContent } from "@/actions/community";
import { Button } from "@/components/ui/button";
import { Dialog, useDialog } from "@/components/ui/dialog";
import { FormError, Textarea } from "@/components/ui/field";
import { useToast } from "@/components/ui/toast";
import { REPORT_REASONS, type ReportReason } from "@/lib/validation";
import { cn } from "@/lib/utils";

export function ReportButton({
  kind,
  id,
  signedIn,
  alreadyReported,
}: {
  kind: "note" | "deck";
  id: string;
  signedIn: boolean;
  alreadyReported: boolean;
}) {
  const dialog = useDialog();
  const toast = useToast();
  const pathname = usePathname();
  const [reason, setReason] = useState<ReportReason | "">("");
  const [details, setDetails] = useState("");
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [reported, setReported] = useState(alreadyReported);

  const triggerClass = "inline-flex items-center gap-1.5 text-sm text-muted hover:text-danger";

  if (!signedIn) {
    return (
      <Link href={`/login?next=${encodeURIComponent(pathname)}`} className={triggerClass}>
        <Flag className="h-3.5 w-3.5" aria-hidden /> Report
      </Link>
    );
  }
  if (reported) {
    return (
      <span className="inline-flex items-center gap-1.5 text-sm text-muted">
        <Flag className="h-3.5 w-3.5" aria-hidden /> Reported
      </span>
    );
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!reason) return setError("Choose a reason");
    setBusy(true);
    setError(undefined);
    try {
      const res = await reportContent({ kind, id, reason, details });
      if (res.ok) {
        setReported(true);
        dialog.close();
        toast.success("Thanks, we've received your report");
      } else setError(res.error);
    } catch {
      setError("Couldn't send the report. Try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <button type="button" className={triggerClass} onClick={dialog.open}>
        <Flag className="h-3.5 w-3.5" aria-hidden /> Report
      </button>
      <Dialog
        control={dialog}
        size="md"
        dismissible={false}
        title={`Report this ${kind}`}
        description="Tell us what's wrong. Reports are private."
      >
        <form onSubmit={submit}>
          <fieldset className="space-y-2">
            <legend className="sr-only">Reason</legend>
            {(Object.entries(REPORT_REASONS) as [ReportReason, string][]).map(([value, label]) => (
              <label
                key={value}
                className={cn(
                  "flex cursor-pointer items-center gap-3 rounded-lg border px-3 py-2 text-sm",
                  reason === value ? "border-accent bg-accent-soft/60" : "border-line hover:bg-canvas",
                )}
              >
                <input
                  type="radio"
                  name="reason"
                  value={value}
                  checked={reason === value}
                  onChange={() => setReason(value)}
                />
                {label}
              </label>
            ))}
          </fieldset>
          <label htmlFor={`report-${id}-details`} className="mt-4 block text-sm font-medium">
            Details <span className="font-normal text-muted">(optional)</span>
          </label>
          <Textarea
            id={`report-${id}-details`}
            value={details}
            onChange={(e) => setDetails(e.target.value)}
            maxLength={1000}
            rows={3}
            className="mt-1.5"
          />
          <div className="mt-3">
            <FormError message={error} />
          </div>
          <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button variant="secondary" onClick={dialog.close} disabled={busy}>
              Cancel
            </Button>
            <Button type="submit" variant="danger" loading={busy}>
              Submit report
            </Button>
          </div>
        </form>
      </Dialog>
    </>
  );
}
