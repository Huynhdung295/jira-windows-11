import { createHash, randomUUID } from "node:crypto";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { basename, extname, join, resolve } from "node:path";
import { strFromU8, unzipSync } from "fflate";
import type { AttachmentIngestInput, AttachmentRecord } from "../../shared/types.ts";
import { ATTACHMENTS_DIR, MEDIA_POLICY } from "../config.ts";
import type { SqliteDatabase } from "../storage/sqliteCompat.ts";

export function sanitizeExtension(fileName: string, mimeType = ""): string {
  const rawExt = extname(basename(fileName || "")).toLowerCase();
  if (/^\.[a-z0-9]{1,8}$/.test(rawExt)) return rawExt;
  const m = mimeType.toLowerCase();
  if (m.includes("png")) return ".png";
  if (m.includes("jpeg") || m.includes("jpg")) return ".jpg";
  if (m.includes("webp")) return ".webp";
  if (m.includes("gif")) return ".gif";
  if (m.includes("svg")) return ".svg";
  if (m.includes("pdf")) return ".pdf";
  if (m.includes("json")) return ".json";
  if (m.includes("csv")) return ".csv";
  if (m.includes("plain")) return ".txt";
  return ".bin";
}

export function isVideoAttachment(fileName: string, mimeType = "", explicitFlag = false): boolean {
  if (explicitFlag) return true;
  if (mimeType.toLowerCase().startsWith("video/")) return true;
  const ext = extname(basename(fileName || "")).toLowerCase();
  return (MEDIA_POLICY.blockedVideoExtensions as readonly string[]).includes(ext);
}

export function inferMimeType(fileName: string, provided = ""): string {
  if (provided && !provided.includes("octet-stream")) return provided;
  const ext = extname(basename(fileName || "")).toLowerCase();
  const map: Record<string, string> = {
    ".png": "image/png",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".gif": "image/gif",
    ".webp": "image/webp",
    ".svg": "image/svg+xml",
    ".pdf": "application/pdf",
    ".json": "application/json",
    ".txt": "text/plain",
    ".log": "text/plain",
    ".md": "text/markdown",
    ".csv": "text/csv",
    ".xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    ".har": "application/json",
    ".xml": "application/xml",
    ".mp4": "video/mp4",
    ".mov": "video/quicktime",
    ".webm": "video/webm",
    ".avi": "video/x-msvideo",
    ".mkv": "video/x-matroska",
  };
  return map[ext] || provided || "application/octet-stream";
}

function stripXmlTags(xml: string): string {
  return xml
    .replace(/<w:p\b[^>]*>/g, "\n")
    .replace(/<w:br\s*\/?>/g, "\n")
    .replace(/<\/row>/g, "\n")
    .replace(/<t\b[^>]*>|<\/t>/g, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/**
 * Extracts searchable plain text from attached text files, JSON/HAR, DOCX, and XLSX archives.
 * Keeps CPU and memory strictly bounded so giant spreadsheets or binary blobs never stall ingest.
 */
export function extractSearchableTextFromBuffer(
  fileName: string,
  mimeType: string,
  buf: Buffer,
): string {
  const ext = extname(basename(fileName || "")).toLowerCase();
  const limit = MEDIA_POLICY.maxExtractedTextChars;

  try {
    if (ext === ".docx" || ext === ".xlsx") {
      const files = unzipSync(new Uint8Array(buf));
      if (ext === ".docx" && files["word/document.xml"]) {
        return stripXmlTags(strFromU8(files["word/document.xml"])).slice(0, limit);
      }
      if (ext === ".xlsx") {
        const chunks: string[] = [];
        if (files["xl/sharedStrings.xml"]) {
          chunks.push(stripXmlTags(strFromU8(files["xl/sharedStrings.xml"])));
        }
        const sheetKeys = Object.keys(files)
          .filter((k) => /^xl\/worksheets\/sheet\d+\.xml$/i.test(k))
          .sort()
          .slice(0, 6);
        for (const sk of sheetKeys) {
          chunks.push(stripXmlTags(strFromU8(files[sk])));
        }
        return chunks.join("\n").slice(0, limit).trim();
      }
      return "";
    }

    if (
      (MEDIA_POLICY.textLikeExtensions as readonly string[]).includes(ext) ||
      mimeType.startsWith("text/") ||
      mimeType.includes("json") ||
      mimeType.includes("xml")
    ) {
      return buf.toString("utf8").slice(0, limit).trim();
    }

    if (ext === ".pdf" || mimeType.includes("pdf")) {
      // Extract lightweight uncompressed PDF literal strings cleanly without native binaries
      const rawLatin = buf.toString("latin1").slice(0, 2_000_000);
      const literalMatches = rawLatin.match(/\((?:\\.|[^()\\]){3,240}\)/g) ?? [];
      const cleaned = literalMatches
        .map((m) =>
          m
            .slice(1, -1)
            .replace(/\\[nrt]/g, " ")
            .replace(/[^\x20-\x7E\u00A0-\uFFFF]/g, ""),
        )
        .filter((s) => /[a-zA-Z0-9]{2}/.test(s))
        .join(" ")
        .replace(/\s+/g, " ")
        .trim();
      return cleaned.slice(0, limit);
    }
  } catch {
    return "";
  }
  return "";
}

export function resolveSafeAttachmentPath(
  localRelPath: string,
  attachmentsDir = ATTACHMENTS_DIR,
): string | null {
  if (!localRelPath) return null;
  const cleanName = basename(localRelPath);
  if (!cleanName || cleanName === "." || cleanName === "..") return null;
  const baseDir = resolve(attachmentsDir);
  const fullPath = resolve(baseDir, cleanName);
  if (!fullPath.startsWith(baseDir)) return null;
  return existsSync(fullPath) ? fullPath : null;
}

export function storeAttachmentForRevision(
  db: SqliteDatabase,
  params: {
    ticketKey: string;
    revision: number;
    input: AttachmentIngestInput;
    attachmentsDir?: string;
    nowIso: string;
  },
): AttachmentRecord {
  const attachmentsDir = params.attachmentsDir ?? ATTACHMENTS_DIR;
  const fileName = basename(params.input.fileName?.trim() || "attachment.bin");
  const mimeType = inferMimeType(fileName, params.input.mimeType);
  const isVideo = isVideoAttachment(fileName, mimeType, params.input.isVideo);

  const id = randomUUID();
  const sourceSection = params.input.sourceSection ?? "attachments";

  if (isVideo) {
    const rec: AttachmentRecord = {
      id,
      ticketKey: params.ticketKey,
      revision: params.revision,
      fileName,
      mimeType,
      sizeBytes: params.input.sizeBytes ?? 0,
      sizeLabel: params.input.sizeLabel || "",
      mediaId: params.input.mediaId || undefined,
      isVideo: true,
      skippedReason: "Video attachment intentionally skipped by Jira Controller policy",
      isPinnedForAi: false,
      sourceSection,
      createdAt: params.nowIso,
    };
    insertAttachmentRow(db, rec);
    return rec;
  }

  let buf: Buffer | null = null;
  if (params.input.base64Content) {
    const stripped = params.input.base64Content.replace(/^data:[^;]+;base64,/i, "");
    const decoded = Buffer.from(stripped, "base64");
    if (decoded.byteLength <= MEDIA_POLICY.maxAttachmentBytes) {
      buf = decoded;
    }
  } else if (typeof params.input.textContent === "string") {
    buf = Buffer.from(params.input.textContent, "utf8");
  }

  let sha256 = "";
  let localRelPath = "";
  let sizeBytes = params.input.sizeBytes ?? 0;
  let extractedText = "";

  if (buf && buf.byteLength > 0) {
    sha256 = createHash("sha256").update(buf).digest("hex");
    sizeBytes = buf.byteLength;
    const ext = sanitizeExtension(fileName, mimeType);
    localRelPath = `${sha256}${ext}`;
    mkdirSync(attachmentsDir, { recursive: true });
    const absPath = join(attachmentsDir, localRelPath);
    if (!existsSync(absPath)) {
      writeFileSync(absPath, buf);
    }
    extractedText = extractSearchableTextFromBuffer(fileName, mimeType, buf);
  }

  // Carry over pin state if an identical file (by sha256 or filename) was pinned earlier
  const prevPinned = db
    .prepare(
      `SELECT is_pinned_for_ai FROM attachments
       WHERE ticket_key = ? AND ((sha256 != '' AND sha256 = ?) OR file_name = ?)
       ORDER BY revision DESC LIMIT 1`,
    )
    .get(params.ticketKey, sha256, fileName) as { is_pinned_for_ai?: number } | undefined;

  const rec: AttachmentRecord = {
    id,
    ticketKey: params.ticketKey,
    revision: params.revision,
    fileName,
    mimeType,
    sizeBytes,
    sizeLabel:
      params.input.sizeLabel ||
      (sizeBytes > 0 ? formatByteLabel(sizeBytes) : ""),
    mediaId: params.input.mediaId || undefined,
    sha256: sha256 || undefined,
    localRelPath: localRelPath || undefined,
    isVideo: false,
    extractedText: extractedText || undefined,
    isPinnedForAi: Boolean(prevPinned?.is_pinned_for_ai),
    sourceSection,
    createdAt: params.nowIso,
  };

  insertAttachmentRow(db, rec);
  return rec;
}

function insertAttachmentRow(db: SqliteDatabase, rec: AttachmentRecord): void {
  db.prepare(
    `INSERT INTO attachments
     (id, ticket_key, revision, file_name, mime_type, size_bytes, size_label, media_id, sha256, local_rel_path, is_video, skipped_reason, extracted_text, is_pinned_for_ai, source_section, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    rec.id,
    rec.ticketKey,
    rec.revision,
    rec.fileName,
    rec.mimeType,
    rec.sizeBytes,
    rec.sizeLabel,
    rec.mediaId ?? "",
    rec.sha256 ?? "",
    rec.localRelPath ?? "",
    rec.isVideo ? 1 : 0,
    rec.skippedReason ?? "",
    rec.extractedText ?? "",
    rec.isPinnedForAi ? 1 : 0,
    rec.sourceSection,
    rec.createdAt,
  );
}

export function formatByteLabel(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}
