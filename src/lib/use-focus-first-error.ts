"use client";

import { useEffect, type RefObject } from "react";

/**
 * After a failed submit, move focus to the first field marked invalid, so a keyboard or screen-reader
 * user lands on the problem (WCAG 3.3.1). Pass something that changes with each result, such as the
 * action state; nothing happens on the first render.
 */
export function useFocusFirstError(form: RefObject<HTMLElement | null>, result: unknown) {
  useEffect(() => {
    if (!result) return;
    const bad = form.current?.querySelector<HTMLElement>('[aria-invalid="true"]');
    bad?.focus();
  }, [form, result]);
}
