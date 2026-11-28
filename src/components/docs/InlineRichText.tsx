import { Fragment } from "react";

function renderPlainOrCode(text: string) {
  const inner = text.split(/(`[^`]+`|\[\[[^\]]+\]\])/g);
  return inner.map((chunk, i) => {
    if (chunk.startsWith("[[") && chunk.endsWith("]]") && chunk.length >= 4) {
      return (
        <kbd
          key={i}
          className="mx-0.5 inline-flex items-center rounded border border-zinc-300 bg-zinc-100 px-1.5 py-0.5 font-mono text-[0.78em] font-semibold text-zinc-900 shadow-[0_1px_0_rgba(0,0,0,0.08)] dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100"
        >
          {chunk.slice(2, -2)}
        </kbd>
      );
    }
    if (chunk.startsWith("`") && chunk.endsWith("`") && chunk.length >= 2) {
      return (
        <code
          key={i}
          className="mx-0.5 rounded border border-zinc-200 bg-zinc-100 px-1.5 py-0.5 font-mono text-[0.84em] font-medium text-zinc-900 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100"
        >
          {chunk.slice(1, -1)}
        </code>
      );
    }
    return <Fragment key={i}>{chunk}</Fragment>;
  });
}

/**
 * Safely renders inline `code`, **strong** (with nested code/kbd), and [[kbd]] keycaps without HTML injection.
 */
export function InlineRichText({ text }: { text: string }) {
  const parts = text.split(/(\*\*[^*]+\*\*)/g);
  return (
    <>
      {parts.map((part, idx) => {
        if (part.startsWith("**") && part.endsWith("**") && part.length >= 4) {
          return (
            <strong key={idx} className="font-semibold text-zinc-950 dark:text-zinc-50">
              {renderPlainOrCode(part.slice(2, -2))}
            </strong>
          );
        }
        return <Fragment key={idx}>{renderPlainOrCode(part)}</Fragment>;
      })}
    </>
  );
}
