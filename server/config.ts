import { existsSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const HERE_DIR = dirname(fileURLToPath(import.meta.url));
export const ROOT_DIR = resolve(HERE_DIR, "..");
export const DIST_DIR = resolve(ROOT_DIR, "dist");
export const SRC_DIR = resolve(ROOT_DIR, "src");
export const EXTENSION_DIR = resolve(ROOT_DIR, "extension");
export const ASSETS_DIR = resolve(ROOT_DIR, "assets");

/** Reads current Extension manifest version & deterministic buildId from disk cleanly without restarting Node. */
export function readRepoExtensionBuildMeta(extensionDir = EXTENSION_DIR): {
  version: string | null;
  buildId: string | null;
} {
  let version: string | null = null;
  let buildId: string | null = null;
  try {
    const manifestPath = join(extensionDir, "manifest.json");
    if (existsSync(manifestPath)) {
      const raw = JSON.parse(readFileSync(manifestPath, "utf8")) as { version?: unknown };
      const ver = typeof raw.version === "string" ? raw.version.trim() : "";
      if (ver) version = ver;
    }
  } catch {
    // ignore invalid manifest json
  }
  try {
    const metaPath = join(extensionDir, "build-meta.json");
    if (existsSync(metaPath)) {
      const meta = JSON.parse(readFileSync(metaPath, "utf8")) as { buildId?: unknown };
      const id = typeof meta.buildId === "string" ? meta.buildId.trim() : "";
      if (id) buildId = id;
    }
  } catch {
    // ignore missing/corrupt build-meta.json
  }
  return { version, buildId };
}

export function readRepoExtensionVersion(extensionDir = EXTENSION_DIR): string | null {
  return readRepoExtensionBuildMeta(extensionDir).version;
}

export const VAULT_DIR = process.env.JIRA_CONTROLLER_VAULT_DIR
  ? resolve(process.env.JIRA_CONTROLLER_VAULT_DIR)
  : resolve(ROOT_DIR, ".vault");

export const DATA_DIR = process.env.JIRA_CONTROLLER_DATA_DIR
  ? resolve(process.env.JIRA_CONTROLLER_DATA_DIR)
  : resolve(ROOT_DIR, ".data");

export const ATTACHMENTS_DIR = resolve(DATA_DIR, "attachments");
export const DB_FILE_PATH = resolve(DATA_DIR, "jira-vault.sqlite");

export const SERVER_CONFIG = {
  host: process.env.JIRA_CONTROLLER_HOST ?? "127.0.0.1",
  port: Number(process.env.JIRA_CONTROLLER_PORT ?? process.env.PORT ?? 4590),
  portScanCount: 10,
} as const;

export const MEDIA_POLICY = {
  maxAttachmentBytes: 50 * 1024 * 1024, // 50 MB hard cap per non-video attachment
  maxExtractedTextChars: 120_000,
  blockedVideoExtensions: [
    ".mp4",
    ".mov",
    ".webm",
    ".avi",
    ".mkv",
    ".m4v",
    ".flv",
    ".wmv",
    ".mpeg",
    ".mpg",
    ".3gp",
    ".ogv",
  ] as const,
  imageExtensions: [".png", ".jpg", ".jpeg", ".gif", ".webp", ".svg", ".bmp", ".ico"] as const,
  textLikeExtensions: [
    ".txt",
    ".md",
    ".log",
    ".json",
    ".csv",
    ".tsv",
    ".xml",
    ".yaml",
    ".yml",
    ".har",
    ".sql",
    ".html",
    ".htm",
  ] as const,
} as const;

export const AUDIT_CONFIG = {
  maxEntries: 500,
  responsePreviewLimit: 6_000,
} as const;
