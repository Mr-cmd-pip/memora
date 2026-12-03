"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useRef, useState } from "react";
import { Flag } from "lucide-react";
import { reportContent } from "@/actions/community";
import { Button } from "@/components/ui/button";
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
  const ref = useRef<HTMLDialogElement>(null);
  const toast = useToast();
  const pathname = usePathname();
  const [reason, setReason] = useState<ReportReason | "">("");
  const [details, setDetails] = useState("");
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [reported, setReported] = useState(alreadyReported);

  const triggerClass = "inline-flex items-center gap-1.5 text-sm text-muted hover:text-red-600";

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
        ref.current?.close();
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
      <button type="button" className={triggerClass} onClick={() => ref.current?.showModal()}>
        <Flag className="h-3.5 w-3.5" aria-hidden /> Report
      </button>
      <dialog
        ref={ref}
        closedby="any"
        aria-labelledby={`report-${id}-title`}
        className="m-auto w-[min(92vw,28rem)] rounded-2xl border border-line bg-surface p-0 text-ink shadow-2xl backdrop:bg-stone-900/40"
      >
        <form onSubmit={submit} className="p-6">
          <h2 id={`report-${id}-title`} className="text-lg font-semibold">
            Report this {kind}
          </h2>
          <p className="mt-1 text-sm text-muted">Tell us what&apos;s wrong. Reports are private.</p>
          <fieldset className="mt-5 space-y-2">
            <legend className="sr-only">Reason</legend>
            {(Object.entries(REPORT_REASONS) as [ReportReason, string][]).map(([value, label]) => (
              <label
                key={value}
                className={cn(
                  "flex cursor-pointer items-center gap-3 rounded-lg border px-3 py-2 text-sm",
                  reason === value ? "border-accent bg-accent-soft/60" : "border-line hover:bg-stone-50",
                )}
              >
                <input
                  type="radio"
                  name="reason"
                  value={value}
                  checked={reason === value}
                  onChange={() => setReason(value)}
                  className="accent-accent"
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
          <div className="mt-5 flex justify-end gap-2">
            <Button variant="secondary" onClick={() => ref.current?.close()} disabled={busy}>
              Cancel
            </Button>
            <Button type="submit" variant="danger" loading={busy}>
              Submit report
            </Button>
          </div>
        </form>
      </dialog>
    </>
  );
}
