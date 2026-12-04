"use client";

import { useSearchParams } from "next/navigation";
import { ExamSkeleton, MatchSkeleton, QuizSkeleton, StudySkeleton } from "@/components/ui/skeletons";

/** The study route's loading screen: a quiz looks nothing like a flashcard, so pick by ?mode=. */
export function StudyLoading() {
  const mode = useSearchParams().get("mode");
  if (mode === "match") return <MatchSkeleton />;
  if (mode === "exam") return <ExamSkeleton />;
  if (mode === "choice" || mode === "written" || mode === "truefalse") return <QuizSkeleton mode={mode} />;
  return <StudySkeleton />;
}
