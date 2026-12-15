"use client";

import { useActionState } from "react";
import { suggestHeadlinesAction, type HeadlineState } from "@/app/admin/actions";

export interface HeadlineLabels {
  hint: string;
  hintLabel: string;
  submit: string;
  pending: string;
  use: string;
  picked: string;
}

/**
 * "Suggest headlines": asks the model for alternatives. Picking one only fills the
 * headline field; nothing is saved until the editor saves the story.
 */
export function HeadlineSuggester({
  articleId,
  targetId,
  labels: ui,
}: {
  articleId: string;
  targetId: string;
  labels: HeadlineLabels;
}) {
  const [state, action, pending] = useActionState<HeadlineState, FormData>(suggestHeadlinesAction, {
    suggestions: [],
  });
  const pick = (h: string) => {
    const input = document.getElementById(targetId) as HTMLInputElement | null;
    if (!input) return;
    input.value = h;
    input.dispatchEvent(new Event("input", { bubbles: true }));
    input.focus();
  };
  return (
    <form action={action} className="stack">
      <input type="hidden" name="articleId" value={articleId} />
      <input
        type="text"
        name="hint"
        maxLength={300}
        placeholder={ui.hint}
        aria-label={ui.hintLabel}
      />
      <button type="submit" disabled={pending}>
        {pending ? ui.pending : ui.submit}
      </button>
      {state.error && <p className="notice error">{state.error}</p>}
      {state.suggestions.length > 0 && (
        <ul className="suggestions">
          {state.suggestions.map((h) => (
            <li key={h}>
              <button type="button" onClick={() => pick(h)} title={ui.use}>
                {h}
              </button>
            </li>
          ))}
        </ul>
      )}
      {state.suggestions.length > 0 && <p className="hint">{ui.picked}</p>}
    </form>
  );
}
