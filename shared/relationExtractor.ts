import type { TicketComment, TicketRelationInput } from "./types.ts";

const ISSUE_KEY_REGEX = /\b([A-Z][A-Z0-9_]{1,14}-\d{1,7})\b/g;
const BROWSE_URL_REGEX = /\/browse\/([A-Z][A-Z0-9_]{1,14}-\d{1,7})\b/gi;

const NON_TICKET_PREFIXES = new Set([
  "UTF",
  "SHA",
  "AES",
  "MD5",
  "TLS",
  "SSL",
  "HTTP",
  "HTTPS",
  "RFC",
  "ISO",
  "ANSI",
  "POSIX",
  "WIN",
  "CVE",
  "CWE",
  "CSS",
  "ECMA",
  "BASE",
  "HMAC",
  "ECDH",
  "RSA",
  "PKCS",
  "UUID",
  "ERR",
  "EXIT",
  "STEP",
  "STAGE",
  "PHASE",
]);

export function normalizeTicketKey(raw: string): string {
  return raw.trim().toUpperCase();
}

export function isValidTicketKey(raw: string): boolean {
  return /^[A-Z][A-Z0-9_]{1,14}-\d{1,7}$/.test(normalizeTicketKey(raw));
}

export function normalizeRelationType(label: string): string {
  const clean = label
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
  return clean || "relates_to";
}

export function extractReferencedKeysFromText(
  text: string,
  selfKey?: string,
): string[] {
  if (!text) return [];
  const normSelf = selfKey ? normalizeTicketKey(selfKey) : "";
  const urlKeys = new Set<string>();

  let m: RegExpExecArray | null;
  BROWSE_URL_REGEX.lastIndex = 0;
  while ((m = BROWSE_URL_REGEX.exec(text)) !== null) {
    const k = normalizeTicketKey(m[1]);
    if (k !== normSelf) urlKeys.add(k);
  }

  const found = new Set<string>(urlKeys);
  ISSUE_KEY_REGEX.lastIndex = 0;
  while ((m = ISSUE_KEY_REGEX.exec(text)) !== null) {
    const k = normalizeTicketKey(m[1]);
    if (!k || k === normSelf) continue;
    const prefix = k.split("-")[0] ?? "";
    if (NON_TICKET_PREFIXES.has(prefix) && !urlKeys.has(k)) continue;
    found.add(k);
  }

  return Array.from(found);
}

export interface NormalizedRelationBundle {
  sourceKey: string;
  targetKey: string;
  targetSummary?: string;
  targetStatus?: string;
  targetType?: string;
  targetUrl?: string;
  relationType: string;
  relationLabel: string;
  origin: "jira_link" | "parent_subtask" | "inline_ref";
}

/**
 * Combines parent, explicit Jira issue links, subtasks, and inline mentions into deduplicated
 * normalized edges so referencing KEY-789 from multiple tickets never duplicates ticket rows.
 */
export function buildNormalizedRelations(params: {
  ticketKey: string;
  parentKey?: string;
  parentSummary?: string;
  explicitRelations: TicketRelationInput[];
  summary: string;
  descriptionMd: string;
  comments: TicketComment[];
  siteHost?: string;
}): NormalizedRelationBundle[] {
  const selfKey = normalizeTicketKey(params.ticketKey);
  const edgeMap = new Map<string, NormalizedRelationBundle>();

  const defaultBrowseUrl = (k: string) =>
    params.siteHost ? `https://${params.siteHost}/browse/${k}` : "";

  const addEdge = (edge: NormalizedRelationBundle) => {
    if (!isValidTicketKey(edge.sourceKey) || !isValidTicketKey(edge.targetKey)) return;
    if (edge.sourceKey === edge.targetKey) return;
    const dedupeKey = `${edge.sourceKey}->${edge.targetKey}::${edge.relationType}`;
    const existing = edgeMap.get(dedupeKey);
    if (!existing) {
      edgeMap.set(dedupeKey, edge);
      return;
    }
    edgeMap.set(dedupeKey, {
      ...existing,
      targetSummary: existing.targetSummary || edge.targetSummary,
      targetStatus: existing.targetStatus || edge.targetStatus,
      targetType: existing.targetType || edge.targetType,
      targetUrl: existing.targetUrl || edge.targetUrl,
    });
  };

  if (params.parentKey && isValidTicketKey(params.parentKey)) {
    const pk = normalizeTicketKey(params.parentKey);
    addEdge({
      sourceKey: pk,
      targetKey: selfKey,
      targetSummary: params.parentSummary,
      targetUrl: defaultBrowseUrl(pk),
      relationType: "parent_of",
      relationLabel: "Parent / Child",
      origin: "parent_subtask",
    });
  }

  const explicitTargetKeys = new Set<string>();
  for (const rel of params.explicitRelations) {
    const target = normalizeTicketKey(rel.targetKey);
    if (!isValidTicketKey(target) || target === selfKey) continue;
    explicitTargetKeys.add(target);
    addEdge({
      sourceKey: selfKey,
      targetKey: target,
      targetSummary: rel.targetSummary,
      targetStatus: rel.targetStatus,
      targetType: rel.targetType,
      targetUrl: rel.targetUrl || defaultBrowseUrl(target),
      relationType: normalizeRelationType(rel.relationType || rel.relationLabel),
      relationLabel: rel.relationLabel?.trim() || rel.relationType || "Relates to",
      origin: rel.origin === "parent_subtask" ? "parent_subtask" : "jira_link",
    });
  }

  function flattenCommentsText(comments: TicketComment[]): string[] {
    const out: string[] = [];
    for (const c of comments) {
      if (c.bodyMd) out.push(c.bodyMd);
      if (Array.isArray(c.replies) && c.replies.length > 0) {
        out.push(...flattenCommentsText(c.replies));
      }
    }
    return out;
  }

  const allText = [
    params.summary,
    params.descriptionMd,
    ...flattenCommentsText(params.comments),
  ].join("\n");

  const inlineKeys = extractReferencedKeysFromText(allText, selfKey);
  const parentNorm = params.parentKey ? normalizeTicketKey(params.parentKey) : "";
  for (const refKey of inlineKeys) {
    if (explicitTargetKeys.has(refKey) || refKey === parentNorm) continue;
    addEdge({
      sourceKey: selfKey,
      targetKey: refKey,
      targetUrl: defaultBrowseUrl(refKey),
      relationType: "inline_ref",
      relationLabel: "Mentioned / Ref",
      origin: "inline_ref",
    });
  }

  return Array.from(edgeMap.values());
}
