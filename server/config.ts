import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const HERE_DIR = dirname(fileURLToPath(import.meta.url));
export const ROOT_DIR = resolve(HERE_DIR, "..");
export const DIST_DIR = resolve(ROOT_DIR, "dist");
export const SRC_DIR = resolve(ROOT_DIR, "src");
export const EXTENSION_DIR = resolve(ROOT_DIR, "extension");
export const ASSETS_DIR = resolve(ROOT_DIR, "assets");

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
