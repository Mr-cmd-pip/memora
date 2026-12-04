"use client";

import { useId, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Target } from "lucide-react";
import { setDailyGoal } from "@/actions/dashboard";
import { Button } from "@/components/ui/button";
import { Dialog, useDialog } from "@/components/ui/dialog";
import { Field, Input } from "@/components/ui/field";
import { useToast } from "@/components/ui/toast";
import { GOAL_MAX, GOAL_MIN, GOAL_PRESETS } from "@/lib/dashboard-limits";
import { cn } from "@/lib/utils";

/** "Change goal": a small dialog with common sizes and a number field. */
export function GoalControl({ goal, variant = "ghost" }: { goal: number; variant?: "ghost" | "secondary" }) {
  const dialog = useDialog();
  const toast = useToast();
  const router = useRouter();
  const id = useId();
  const [value, setValue] = useState(String(goal));
  const [error, setError] = useState("");
  const [pending, start] = useTransition();

  function save(n: number) {
    setError("");
    start(async () => {
      const res = await setDailyGoal(n);
      if (!res.ok) {
        setError(res.error);
        return;
      }
      dialog.close();
      toast.success(`Daily goal set to ${res.data.dailyGoal} cards`);
      router.refresh();
    });
  }

  return (
    <>
      <Button
        size="sm"
        variant={variant}
        onClick={() => {
          setValue(String(goal));
          setError("");
          dialog.open();
        }}
      >
        <Target className="h-4 w-4" aria-hidden /> Change goal
      </Button>
      <Dialog
        control={dialog}
        title="Daily goal"
        description="How many cards do you want to rate each day? Every study mode counts."
        footer={
          <>
            <Button variant="secondary" onClick={dialog.close} type="button">
              Cancel
            </Button>
            <Button type="submit" form={`${id}-form`} loading={pending}>
              Save goal
            </Button>
          </>
        }
      >
        <form
          id={`${id}-form`}
          onSubmit={(e) => {
            e.preventDefault();
            save(Number(value));
          }}
          className="space-y-4"
        >
          <div className="flex flex-wrap gap-2" role="group" aria-label="Common goals">
            {GOAL_PRESETS.map((p) => (
              <Button
                key={p}
                type="button"
                size="sm"
                variant="secondary"
                aria-pressed={Number(value) === p}
                className={cn("min-w-12 aria-pressed:border-accent aria-pressed:bg-accent-soft aria-pressed:text-accent")}
                onClick={() => setValue(String(p))}
              >
                {p}
              </Button>
            ))}
          </div>
          <Field label="Cards per day" htmlFor={`${id}-goal`} error={error} hint={`From ${GOAL_MIN} to ${GOAL_MAX}.`}>
            <Input
              id={`${id}-goal`}
              type="number"
              inputMode="numeric"
              min={GOAL_MIN}
              max={GOAL_MAX}
              step={1}
              required
              value={value}
              onChange={(e) => setValue(e.target.value)}
              aria-invalid={!!error || undefined}
              aria-describedby={error ? `${id}-goal-error` : undefined}
              className="w-32"
            />
          </Field>
        </form>
      </Dialog>
    </>
  );
}
