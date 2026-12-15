"use client";

import { useState } from "react";

/** Copies the current value of a field (so edits not yet saved are copied too). */
export function CopyButton({
  targetId,
  label,
  done: doneLabel,
}: {
  targetId: string;
  label: string;
  done: string;
}) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      className="btn"
      onClick={async () => {
        const el = document.getElementById(targetId) as HTMLTextAreaElement | null;
        if (!el) return;
        await navigator.clipboard.writeText(el.value);
        setDone(true);
        setTimeout(() => setDone(false), 1500);
      }}
    >
      {done ? doneLabel : label}
    </button>
  );
}
