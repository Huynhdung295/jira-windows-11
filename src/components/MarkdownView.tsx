import { ArrowUpRight, ExternalLink, Image as ImageIcon, X } from "lucide-react";
import { type ReactNode, useEffect, useRef, useState } from "react";
import type { AttachmentRecord } from "../../shared/types.ts";

interface MarkdownViewProps {
  markdown: string;
  attachments?: AttachmentRecord[];
  onSelectTicketKey?: (key: string) => void;
}

function resolveAttachmentImageUrl(
  alt: string,
  rawSrc: string,
  attachments: AttachmentRecord[] | undefined,
): { url: string; label: string; isLocalCached: boolean } {
  const candidates = (attachments ?? []).filter(
    (a) => !a.isVideo && a.mimeType.startsWith("image/") && Boolean(a.localRelPath),
  );
  const srcClean = rawSrc.trim();
  const srcBase = (() => {
    try {
      const noQuery = srcClean.split("?")[0] ?? srcClean;
      return decodeURIComponent(noQuery.split("/").pop() || "").toLowerCase();
    } catch {
      return "";
    }
  })();
  const altClean = alt.trim().toLowerCase();

  const match = candidates.find((a) => {
    const fn = a.fileName.toLowerCase();
    if (altClean && fn === altClean) return true;
    if (srcClean.toLowerCase() === fn) return true;
    if (srcBase && fn === srcBase) return true;
    if (a.mediaId && srcClean.includes(a.mediaId)) return true;
    return false;
  });

  if (match) {
    return {
      url: `/api/attachments/${encodeURIComponent(match.id)}/file`,
      label: match.fileName,
      isLocalCached: true,
    };
  }

  const isSafeExternal =
    /^https?:\/\//i.test(srcClean) ||
    /^\/api\/attachments\//i.test(srcClean) ||
    /^data:image\/(?!svg)/i.test(srcClean);
  return {
    url: isSafeExternal ? srcClean : "",
    label: alt.trim() || srcBase || "image",
    isLocalCached: false,
  };
}

function InlineImageFigure({
  alt,
  rawSrc,
  attachments,
  onOpenZoom,
}: {
  alt: string;
  rawSrc: string;
  attachments?: AttachmentRecord[];
  onOpenZoom: (url: string, label: string) => void;
}) {
  const [failed, setFailed] = useState(false);
  const resolved = resolveAttachmentImageUrl(alt, rawSrc, attachments);

  if (!resolved.url || failed) {
    return (
      <span className="my-1.5 inline-flex items-center gap-1.5 rounded-md border border-zinc-200 bg-zinc-50 px-2.5 py-1.5 font-mono text-[11px] text-zinc-600 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-300">
        <ImageIcon className="h-3.5 w-3.5 shrink-0 text-zinc-400" />
        <span>Image: {resolved.label}</span>
      </span>
    );
  }

  return (
    <button
      type="button"
      onClick={() => onOpenZoom(resolved.url, resolved.label)}
      title={resolved.label}
      className="group my-2 block max-w-full overflow-hidden rounded-lg border border-zinc-200 bg-zinc-50 text-left transition-colors hover:border-zinc-400 dark:border-zinc-800 dark:bg-zinc-950"
    >
      <img
        src={resolved.url}
        alt={resolved.label}
        onError={() => setFailed(true)}
        className="max-h-72 max-w-full bg-zinc-100/60 object-contain dark:bg-zinc-950"
      />
      <div className="flex items-center gap-1.5 border-t border-zinc-200 bg-white px-2.5 py-1 font-mono text-[10.5px] text-zinc-500 dark:border-zinc-800 dark:bg-zinc-900/70">
        <ImageIcon className="h-3 w-3 shrink-0" />
        <span className="truncate">{resolved.label}</span>
      </div>
    </button>
  );
}

function renderInline(
  line: string,
  onSelectTicketKey?: (key: string) => void,
  attachments?: AttachmentRecord[],
  onOpenZoom?: (url: string, label: string) => void,
): ReactNode[] {
  const parts: ReactNode[] = [];
  const tokenRe =
    /(!\[([^\]]*)\]\(([^)\s]+)\)|\*\*[^*]+\*\*|`[^`]+`|\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)|\b[A-Z][A-Z0-9_]{1,14}-\d{1,7}\b)/g;
  let lastIdx = 0;
  let m: RegExpExecArray | null;
  let k = 0;

  while ((m = tokenRe.exec(line)) !== null) {
    if (m.index > lastIdx) {
      parts.push(line.slice(lastIdx, m.index));
    }
    const raw = m[0];
    if (raw.startsWith("![")) {
      const imgAlt = m[2] ?? "";
      const imgSrc = m[3] ?? "";
      parts.push(
        <InlineImageFigure
          key={k++}
          alt={imgAlt}
          rawSrc={imgSrc}
          attachments={attachments}
          onOpenZoom={(url, label) => onOpenZoom?.(url, label)}
        />,
      );
    } else if (raw.startsWith("**") && raw.endsWith("**")) {
      parts.push(
        <strong key={k++} className="font-semibold text-zinc-950 dark:text-zinc-50">
          {raw.slice(2, -2)}
        </strong>,
      );
    } else if (raw.startsWith("`") && raw.endsWith("`")) {
      parts.push(
        <code
          key={k++}
          className="rounded border border-zinc-200 bg-zinc-100 px-1 py-0.5 font-mono text-[11px] text-zinc-900 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100"
        >
          {raw.slice(1, -1)}
        </code>,
      );
    } else if (m[4] && m[5]) {
      parts.push(
        <a
          key={k++}
          href={m[5]}
          target="_blank"
          rel="noopener noreferrer"
          className="group inline-flex cursor-pointer items-center gap-0.5 underline decoration-zinc-400 underline-offset-2 hover:text-zinc-950 dark:hover:text-white"
        >
          <span>{m[4]}</span>
          <ExternalLink className="h-2.5 w-2.5 shrink-0 opacity-0 group-hover:opacity-100" />
        </a>,
      );
    } else if (/^[A-Z][A-Z0-9_]{1,14}-\d{1,7}$/.test(raw)) {
      parts.push(
        onSelectTicketKey ? (
          <button
            key={k++}
            type="button"
            onClick={() => onSelectTicketKey(raw)}
            className="group inline-flex cursor-pointer items-center gap-0.5 rounded border border-zinc-300 bg-zinc-100 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-zinc-900 hover:border-zinc-500 hover:bg-zinc-200 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100 dark:hover:bg-zinc-700"
          >
            <span>{raw}</span>
            <ArrowUpRight className="h-2.5 w-2.5 opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100" />
          </button>
        ) : (
          <span
            key={k++}
            className="rounded bg-zinc-100 px-1 py-0.5 font-mono text-[11px] font-semibold dark:bg-zinc-800"
          >
            {raw}
          </span>
        ),
      );
    }
    lastIdx = m.index + raw.length;
  }

  if (lastIdx < line.length) {
    parts.push(line.slice(lastIdx));
  }
  return parts;
}

export function MarkdownView({ markdown, attachments, onSelectTicketKey }: MarkdownViewProps) {
  const [zoomImg, setZoomImg] = useState<{ url: string; label: string } | null>(null);
  const dlgRef = useRef<HTMLDialogElement | null>(null);

  useEffect(() => {
    const dlg = dlgRef.current;
    if (!dlg) return;
    if (zoomImg && !dlg.open) dlg.showModal();
    else if (!zoomImg && dlg.open) dlg.close();
  }, [zoomImg]);

  if (!markdown.trim()) {
    return <p className="text-xs italic text-zinc-400">(Empty description)</p>;
  }

  const inlineOpts = (line: string) =>
    renderInline(line, onSelectTicketKey, attachments, (url, label) => setZoomImg({ url, label }));

  const lines = markdown.replace(/\r\n/g, "\n").split("\n");
  const blocks: ReactNode[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];

    const standaloneImgMatch = /^!\[([^\]]*)\]\(([^)\s]+)\)$/.exec(line.trim());
    if (standaloneImgMatch) {
      blocks.push(
        <InlineImageFigure
          key={`img-${i}`}
          alt={standaloneImgMatch[1] ?? ""}
          rawSrc={standaloneImgMatch[2] ?? ""}
          attachments={attachments}
          onOpenZoom={(url, label) => setZoomImg({ url, label })}
        />,
      );
      i++;
      continue;
    }

    if (line.startsWith("```")) {
      const lang = line.slice(3).trim();
      const codeLines: string[] = [];
      i++;
      while (i < lines.length && !lines[i].startsWith("```")) {
        codeLines.push(lines[i]);
        i++;
      }
      i++;
      blocks.push(
        <div
          key={`code-${i}`}
          className="my-2 overflow-hidden rounded-md border border-zinc-200 bg-zinc-950 text-zinc-100 dark:border-zinc-800"
        >
          {lang && (
            <div className="border-b border-zinc-800 px-3 py-1 font-mono text-[10px] uppercase text-zinc-400">
              {lang}
            </div>
          )}
          <pre className="overflow-x-auto p-3 font-mono text-[11.5px] leading-relaxed">
            <code>{codeLines.join("\n")}</code>
          </pre>
        </div>,
      );
      continue;
    }

    if (/^#{1,6}\s+/.test(line)) {
      const level = line.match(/^#+/)?.[0].length ?? 2;
      const text = line.replace(/^#+\s+/, "");
      const cls =
        level === 1
          ? "mt-3 mb-1.5 text-base font-bold text-zinc-950 dark:text-zinc-50"
          : level === 2
            ? "mt-3 mb-1 text-sm font-bold text-zinc-950 dark:text-zinc-50"
            : "mt-2.5 mb-1 text-xs font-bold uppercase tracking-wide text-zinc-800 dark:text-zinc-200";
      blocks.push(
        <div key={`h-${i}`} className={cls}>
          {inlineOpts(text)}
        </div>,
      );
      i++;
      continue;
    }

    if (line.startsWith("> ")) {
      const quoteLines: string[] = [];
      while (i < lines.length && lines[i].startsWith("> ")) {
        quoteLines.push(lines[i].slice(2));
        i++;
      }
      blocks.push(
        <blockquote
          key={`q-${i}`}
          className="my-2 border-l-2 border-zinc-400 pl-3 text-xs italic text-zinc-600 dark:border-zinc-600 dark:text-zinc-400"
        >
          {quoteLines.map((ql, qi) => (
            <p key={qi}>{inlineOpts(ql)}</p>
          ))}
        </blockquote>,
      );
      continue;
    }

    if (line.startsWith("| ") && i + 1 < lines.length && /^\|[\s-|]+$/.test(lines[i + 1])) {
      const headerCells = line
        .split("|")
        .slice(1, -1)
        .map((c) => c.trim());
      i += 2;
      const bodyRows: string[][] = [];
      while (i < lines.length && lines[i].startsWith("|")) {
        bodyRows.push(
          lines[i]
            .split("|")
            .slice(1, -1)
            .map((c) => c.trim()),
        );
        i++;
      }
      blocks.push(
        <div key={`tbl-${i}`} className="my-2 overflow-x-auto rounded-md border border-zinc-200 dark:border-zinc-800">
          <table className="w-full border-collapse text-left text-xs">
            <thead className="bg-zinc-100 dark:bg-zinc-900">
              <tr>
                {headerCells.map((hc, ci) => (
                  <th key={ci} className="border-b border-zinc-200 px-2.5 py-1.5 font-semibold dark:border-zinc-800">
                    {hc}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {bodyRows.map((row, ri) => (
                <tr key={ri} className="border-b border-zinc-200/70 last:border-b-0 dark:border-zinc-800">
                  {row.map((cell, ci) => (
                    <td key={ci} className="px-2.5 py-1.5">
                      {inlineOpts(cell)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>,
      );
      continue;
    }

    if (/^[-*]\s+/.test(line)) {
      const items: string[] = [];
      while (i < lines.length && /^[-*]\s+/.test(lines[i])) {
        items.push(lines[i].replace(/^[-*]\s+/, ""));
        i++;
      }
      blocks.push(
        <ul key={`ul-${i}`} className="my-1.5 list-disc space-y-1 pl-5 text-xs">
          {items.map((item, ii) => (
            <li key={ii}>{inlineOpts(item)}</li>
          ))}
        </ul>,
      );
      continue;
    }

    if (line.trim() === "---") {
      blocks.push(<hr key={`hr-${i}`} className="my-3 border-zinc-200 dark:border-zinc-800" />);
      i++;
      continue;
    }

    if (line.trim() === "") {
      i++;
      continue;
    }

    blocks.push(
      <p key={`p-${i}`} className="my-1 text-xs leading-relaxed text-zinc-800 dark:text-zinc-200">
        {inlineOpts(line)}
      </p>,
    );
    i++;
  }

  return (
    <>
      <div className="space-y-0.5">{blocks}</div>
      <dialog
        ref={dlgRef}
        closedby="closerequest"
        aria-labelledby="md-img-zoom-title"
        onCancel={(e) => {
          e.preventDefault();
          setZoomImg(null);
        }}
        className="w-full max-w-4xl"
      >
        {zoomImg && (
          <div className="flex flex-col p-4 text-xs">
            <div className="mb-3 flex items-center justify-between border-b border-zinc-200 pb-2 dark:border-zinc-800">
              <span id="md-img-zoom-title" className="font-mono font-bold">
                {zoomImg.label}
              </span>
              <button
                type="button"
                aria-label="Close"
                onClick={() => setZoomImg(null)}
                className="rounded p-1 hover:bg-zinc-100 dark:hover:bg-zinc-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <img
              src={zoomImg.url}
              alt={zoomImg.label}
              className="mx-auto max-h-[78vh] max-w-full rounded border border-zinc-200 object-contain dark:border-zinc-800"
            />
          </div>
        )}
      </dialog>
    </>
  );
}
