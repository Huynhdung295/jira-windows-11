import { FileText, Film, Image as ImageIcon, Pin, Upload, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { AttachmentRecord } from "../../shared/types.ts";
import { useProgressiveSlice } from "../hooks/useInfiniteScroll.ts";
import { useI18n } from "../i18n/I18nContext.tsx";
import { jiraApi } from "../lib/api.ts";

interface AttachmentsViewProps {
  ticketKey: string;
  attachments: AttachmentRecord[];
  onRefresh: () => Promise<void>;
}

const ATT_CHUNK_SIZE = 12;

export function AttachmentsView({ ticketKey, attachments, onRefresh }: AttachmentsViewProps) {
  const { t } = useI18n();
  const [previewAtt, setPreviewAtt] = useState<AttachmentRecord | null>(null);
  const [uploading, setUploading] = useState(false);
  const [attNotice, setAttNotice] = useState<string | null>(null);
  const previewDlgRef = useRef<HTMLDialogElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const dlg = previewDlgRef.current;
    if (!dlg) return;
    if (previewAtt && !dlg.open) dlg.showModal();
    else if (!previewAtt && dlg.open) dlg.close();
  }, [previewAtt]);

  const handleTogglePin = async (att: AttachmentRecord) => {
    setAttNotice(null);
    try {
      await jiraApi.pinAttachment(att.id, !att.isPinnedForAi);
      await onRefresh();
    } catch (err) {
      setAttNotice(err instanceof Error ? err.message : String(err));
    }
  };

  const handleManualFileSelect = async (file: File | undefined) => {
    if (!file) return;
    setUploading(true);
    setAttNotice(null);
    try {
      const buf = await file.arrayBuffer();
      const bytes = new Uint8Array(buf);
      let bin = "";
      for (let i = 0; i < bytes.length; i += 0x8000) {
        bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
      }
      const res = await jiraApi.uploadManualAttachment(ticketKey, {
        fileName: file.name,
        mimeType: file.type || undefined,
        base64Content: btoa(bin),
      });
      if (res.attachment.isVideo) {
        setAttNotice(`${res.attachment.fileName}: ${t("video_skipped_badge")}`);
      }
      await onRefresh();
    } catch (err) {
      setAttNotice(err instanceof Error ? err.message : String(err));
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const nonVideos = attachments.filter((a) => !a.isVideo);
  const skippedVideos = attachments.filter((a) => a.isVideo);
  const {
    visibleItems: pagedNonVideos,
    visibleCount,
    totalCount,
    hasMore,
    loadMore,
    sentinelRef,
  } = useProgressiveSlice(nonVideos, ATT_CHUNK_SIZE, `${ticketKey}:${nonVideos.length}`);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-zinc-200 bg-white p-3 text-xs dark:border-zinc-800 dark:bg-zinc-900/60">
        <div>
          <span className="font-semibold">
            {nonVideos.length} cached non-video file(s)
          </span>
          {skippedVideos.length > 0 && (
            <span className="ml-2 text-zinc-500">
              · {skippedVideos.length} video(s) skipped by policy
            </span>
          )}
        </div>
        <div>
          <input
            ref={fileInputRef}
            id="jc-attachment-upload"
            name="attachmentFile"
            type="file"
            className="hidden"
            onChange={(e) => void handleManualFileSelect(e.target.files?.[0])}
          />
          <button
            type="button"
            disabled={uploading}
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 rounded-md border border-zinc-300 bg-white px-2.5 py-1.5 font-semibold hover:bg-zinc-100 disabled:opacity-50 dark:border-zinc-700 dark:bg-zinc-900 dark:hover:bg-zinc-800"
          >
            <Upload className="h-3.5 w-3.5" />
            {uploading ? "Saving..." : "Attach Local Spec / Image"}
          </button>
        </div>
      </div>

      {attNotice && (
        <div className="rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-900 dark:border-amber-800 dark:bg-amber-950/35 dark:text-amber-200">
          {attNotice}
        </div>
      )}

      {skippedVideos.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {skippedVideos.map((v) => (
            <div
              key={v.id}
              className="inline-flex items-center gap-1.5 rounded-md border border-dashed border-zinc-300 bg-zinc-100 px-2.5 py-1 text-[11px] text-zinc-600 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-400"
            >
              <Film className="h-3.5 w-3.5" />
              <span className="font-mono">{v.fileName}</span>
              <span>({v.sizeLabel || t("video_skipped_badge")})</span>
            </div>
          ))}
        </div>
      )}

      {nonVideos.length === 0 ? (
        <div className="rounded-lg border border-zinc-200 bg-white p-8 text-center text-xs text-zinc-500 dark:border-zinc-800 dark:bg-zinc-900/50">
          No cached images or spec files yet for this revision.
        </div>
      ) : (
        <div className="space-y-2">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {pagedNonVideos.map((att) => {
            const isImg = att.mimeType.startsWith("image/") && Boolean(att.localRelPath);
            const fileUrl = `/api/attachments/${encodeURIComponent(att.id)}/file`;
            return (
              <div
                key={att.id}
                className="jc-virtual-card flex flex-col overflow-hidden rounded-lg border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900/60"
              >
                {isImg ? (
                  <button
                    type="button"
                    onClick={() => setPreviewAtt(att)}
                    className="h-36 w-full overflow-hidden border-b border-zinc-200 bg-zinc-100 dark:border-zinc-800 dark:bg-zinc-950"
                  >
                    <img
                      src={fileUrl}
                      alt={att.fileName}
                      className="h-full w-full object-contain"
                    />
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => setPreviewAtt(att)}
                    className="flex h-28 w-full flex-col items-center justify-center gap-1 border-b border-zinc-200 bg-zinc-50 text-zinc-500 hover:bg-zinc-100 dark:border-zinc-800 dark:bg-zinc-950 dark:hover:bg-zinc-900"
                  >
                    {att.mimeType.startsWith("image/") ? (
                      <ImageIcon className="h-6 w-6" />
                    ) : (
                      <FileText className="h-6 w-6" />
                    )}
                    <span className="font-mono text-[10px]">
                      {att.localRelPath ? "Click to inspect" : "Metadata only"}
                    </span>
                  </button>
                )}

                <div className="flex flex-1 flex-col justify-between p-2.5 text-xs">
                  <div>
                    <div className="truncate font-mono text-[11px] font-semibold" title={att.fileName}>
                      {att.fileName}
                    </div>
                    <div className="mt-0.5 text-[10px] text-zinc-500">
                      {att.sizeLabel || att.mimeType} · {att.sourceSection}
                    </div>
                  </div>
                  <div className="mt-2 flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => void handleTogglePin(att)}
                      className={`inline-flex items-center gap-1 rounded px-2 py-0.5 text-[10.5px] font-semibold ${
                        att.isPinnedForAi
                          ? "bg-zinc-950 text-white dark:bg-zinc-100 dark:text-zinc-950"
                          : "border border-zinc-300 text-zinc-700 hover:bg-zinc-100 dark:border-zinc-700 dark:text-zinc-300"
                      }`}
                    >
                      <Pin className="h-3 w-3" />
                      {att.isPinnedForAi ? "AI Pinned" : "Pin for AI"}
                    </button>
                    {att.localRelPath && (
                      <a
                        href={fileUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-[11px] font-medium underline"
                      >
                        Open
                      </a>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
          </div>
          <div className="flex items-center justify-between pt-2 text-[11px] text-zinc-500">
            <span className="font-mono">
              {t("infinite_showing")} {visibleCount} / {totalCount}
            </span>
            {hasMore && (
              <button
                type="button"
                onClick={loadMore}
                className="rounded border border-zinc-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-zinc-700 hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-200"
              >
                {t("infinite_load_more")}
              </button>
            )}
          </div>
          <div ref={sentinelRef} aria-hidden="true" className="h-1 w-full" />
        </div>
      )}

      <dialog
        ref={previewDlgRef}
        closedby="closerequest"
        aria-labelledby="att-preview-title"
        onCancel={(e) => {
          e.preventDefault();
          setPreviewAtt(null);
        }}
        className="w-full max-w-4xl"
      >
        {previewAtt && (
          <div className="flex max-h-[86vh] flex-col p-4 text-xs">
            <div className="mb-3 flex items-center justify-between border-b border-zinc-200 pb-2 dark:border-zinc-800">
              <h1 id="att-preview-title" className="truncate font-mono text-sm font-semibold">
                {previewAtt.fileName}
              </h1>
              <button
                type="button"
                aria-label={t("common_close")}
                onClick={() => setPreviewAtt(null)}
                className="rounded p-1 text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="flex-1 overflow-auto">
              {previewAtt.mimeType.startsWith("image/") && previewAtt.localRelPath ? (
                <img
                  src={`/api/attachments/${encodeURIComponent(previewAtt.id)}/file`}
                  alt={previewAtt.fileName}
                  className="mx-auto max-h-[70vh] rounded border border-zinc-200 object-contain dark:border-zinc-800"
                />
              ) : previewAtt.extractedText ? (
                <pre className="whitespace-pre-wrap rounded-md border border-zinc-200 bg-zinc-50 p-3 font-mono text-[11px] dark:border-zinc-800 dark:bg-zinc-950">
                  {previewAtt.extractedText}
                </pre>
              ) : (
                <p className="py-8 text-center text-zinc-500">
                  No inline preview available. Use the Open button to view the cached file.
                </p>
              )}
            </div>
          </div>
        )}
      </dialog>
    </div>
  );
}
