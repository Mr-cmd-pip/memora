import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { MAX_SOURCE_CHARS, remainingThisHour } from "@/lib/ai";
import { loadSource, parseSourceRef, toSourceInfo } from "@/lib/ai-sources";
import { Summarizer } from "@/components/ai/summarizer";

export const metadata: Metadata = { title: "Summarize" };

export default async function SummarizePage({ searchParams }: { searchParams: Promise<{ source?: string }> }) {
  const { source } = await searchParams;
  const user = await requireUser(`/ai/summarize?source=${encodeURIComponent(source ?? "")}`);
  const ref = parseSourceRef(source);
  // No source chosen yet: the AI Studio hub lists notes, files and summaries to pick from.
  if (!source) redirect("/ai");
  const src = ref && ref.kind !== "summary" ? await loadSource(user.id, ref) : null;
  if (!src) notFound();
  return <Summarizer source={toSourceInfo(src)} maxChars={MAX_SOURCE_CHARS} remaining={await remainingThisHour(user.id)} />;
}
