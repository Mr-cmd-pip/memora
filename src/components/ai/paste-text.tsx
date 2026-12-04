"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { ClipboardPaste } from "lucide-react";
import { createTextDocument } from "@/actions/ai";
import { Button } from "@/components/ui/button";
import { Field, FormError, Input, Textarea } from "@/components/ui/field";

const MAX_CHARS = 500_000;

/** Paste or type text to use as study material. It's saved privately like an uploaded file. */
export function PasteText() {
  const router = useRouter();
  const [title, setTitle] = useState("");
  const [text, setText] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const chars = text.trim().length;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    if (chars < 20) return setError("Paste at least a few sentences of text.");
    setSaving(true);
    const res = await createTextDocument({ title: title.trim() || firstLine(text), text }).catch(() => ({
      ok: false as const,
      error: "Couldn't reach the server. Your text is still here; try again.",
    }));
    if (!res.ok) {
      setSaving(false);
      setError(res.error);
      return;
    }
    router.push(`/ai/documents/${res.data.id}`);
  }

  return (
    <form onSubmit={submit} className="space-y-4 rounded-xl border border-line bg-surface p-5">
      <Field label="Title" htmlFor="paste-title" hint="Optional. Defaults to the first line.">
        <Input id="paste-title" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={120} placeholder="e.g. Lecture 4: Enzymes" />
      </Field>
      <Field label="Text" htmlFor="paste-text">
        <Textarea
          id="paste-text"
          value={text}
          onChange={(e) => setText(e.target.value)}
          maxLength={MAX_CHARS}
          rows={10}
          placeholder="Paste notes, an article or a transcript. Headings starting with # become sections."
          aria-describedby="paste-count"
        />
      </Field>
      <FormError message={error} />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p id="paste-count" className="text-xs text-muted tabular-nums">
          {chars.toLocaleString("en-US")} / {MAX_CHARS.toLocaleString("en-US")} characters
        </p>
        <Button type="submit" loading={saving} disabled={chars === 0}>
          {!saving && <ClipboardPaste className="h-4 w-4" aria-hidden />} Use this text
        </Button>
      </div>
    </form>
  );
}

const firstLine = (t: string) =>
  t
    .trim()
    .split("\n")[0]!
    .replace(/^#+\s*/, "")
    .slice(0, 80)
    .trim() || "Pasted text";
