import type {
  CommentDiffResult,
  FieldChangeItem,
  SnapshotDiffResult,
  TextDiffLine,
  TicketComment,
  TicketRelationInput,
  TicketSnapshot,
} from "./types.ts";

const MAX_LCS_LINES = 600;

export function diffTextLines(beforeText: string, afterText: string): TextDiffLine[] {
  const aLines = beforeText.replace(/\r\n/g, "\n").split("\n");
  const bLines = afterText.replace(/\r\n/g, "\n").split("\n");

  if (aLines.length === 1 && aLines[0] === "" && bLines.length === 1 && bLines[0] === "") {
    return [];
  }
  if (aLines.join("\n") === bLines.join("\n")) {
    return aLines.map((text) => ({ type: "same", text }));
  }

  // Fallback for huge logs to stay O(N) without blowing memory
  if (aLines.length > MAX_LCS_LINES || bLines.length > MAX_LCS_LINES) {
    const out: TextDiffLine[] = [];
    const maxLen = Math.max(aLines.length, bLines.length);
    for (let i = 0; i < maxLen; i++) {
      const a = aLines[i];
      const b = bLines[i];
      if (a === b && a !== undefined) {
        out.push({ type: "same", text: a });
      } else {
        if (a !== undefined) out.push({ type: "del", text: a });
        if (b !== undefined) out.push({ type: "add", text: b });
      }
    }
    return out;
  }

  const m = aLines.length;
  const n = bLines.length;
  const dp: Uint16Array[] = Array.from({ length: m + 1 }, () => new Uint16Array(n + 1));

  for (let i = m - 1; i >= 0; i--) {
    for (let j = n - 1; j >= 0; j--) {
      dp[i][j] =
        aLines[i] === bLines[j]
          ? dp[i + 1][j + 1] + 1
          : Math.max(dp[i + 1][j], dp[i][j + 1]);
    }
  }

  const diff: TextDiffLine[] = [];
  let i = 0;
  let j = 0;
  while (i < m && j < n) {
    if (aLines[i] === bLines[j]) {
      diff.push({ type: "same", text: aLines[i] });
      i++;
      j++;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      diff.push({ type: "del", text: aLines[i] });
      i++;
    } else {
      diff.push({ type: "add", text: bLines[j] });
      j++;
    }
  }
  while (i < m) {
    diff.push({ type: "del", text: aLines[i++] });
  }
  while (j < n) {
    diff.push({ type: "add", text: bLines[j++] });
  }
  return diff;
}

function normalizeCommentKey(c: TicketComment, idx: number): string {
  if (c.id && !c.id.startsWith("dom-idx-")) return `id:${c.id}`;
  return `sig:${c.author.trim().toLowerCase()}|${c.createdAt.trim()}|${idx}`;
}

function flattenCommentsForDiff(comments: TicketComment[]): TicketComment[] {
  const flat: TicketComment[] = [];
  for (const c of comments) {
    flat.push(c);
    if (Array.isArray(c.replies)) {
      for (const r of c.replies) {
        flat.push({
          ...r,
          bodyMd: r.bodyMd,
          parentId: r.parentId || c.id,
        });
      }
    }
  }
  return flat;
}

export function diffComments(
  beforeComments: TicketComment[],
  afterComments: TicketComment[],
): CommentDiffResult {
  const flatBefore = flattenCommentsForDiff(beforeComments);
  const flatAfter = flattenCommentsForDiff(afterComments);
  const beforeMap = new Map<string, TicketComment>();
  flatBefore.forEach((c, i) => beforeMap.set(normalizeCommentKey(c, i), c));

  const matchedBeforeKeys = new Set<string>();
  const added: TicketComment[] = [];
  const edited: { before: TicketComment; after: TicketComment }[] = [];
  let unchangedCount = 0;

  flatAfter.forEach((after, i) => {
    const directKey = normalizeCommentKey(after, i);
    let prev = beforeMap.get(directKey);
    let matchedKey = prev ? directKey : "";

    // Secondary match when positional index shifted but id or (author + timestamp) matches
    if (!prev) {
      for (const [k, cand] of beforeMap.entries()) {
        if (matchedBeforeKeys.has(k)) continue;
        const sameId = Boolean(after.id && cand.id && after.id === cand.id);
        const sameAuthorTime =
          after.author.trim().toLowerCase() === cand.author.trim().toLowerCase() &&
          after.createdAt.trim() === cand.createdAt.trim() &&
          after.createdAt.trim().length > 0;
        if (sameId || sameAuthorTime) {
          prev = cand;
          matchedKey = k;
          break;
        }
      }
    }

    if (!prev) {
      added.push(after);
      return;
    }

    matchedBeforeKeys.add(matchedKey);
    if (prev.bodyMd.trim() !== after.bodyMd.trim()) {
      edited.push({ before: prev, after });
    } else {
      unchangedCount++;
    }
  });

  const deleted: TicketComment[] = [];
  for (const [k, cand] of beforeMap.entries()) {
    if (!matchedBeforeKeys.has(k)) {
      deleted.push(cand);
    }
  }

  return { added, edited, deleted, unchangedCount };
}

function diffRelationLists(
  beforeRels: TicketRelationInput[],
  afterRels: TicketRelationInput[],
): { added: TicketRelationInput[]; removed: TicketRelationInput[] } {
  const sig = (r: TicketRelationInput) => `${r.targetKey}::${r.relationType}`;
  const bMap = new Map(beforeRels.map((r) => [sig(r), r]));
  const aMap = new Map(afterRels.map((r) => [sig(r), r]));

  const added = afterRels.filter((r) => !bMap.has(sig(r)));
  const removed = beforeRels.filter((r) => !aMap.has(sig(r)));
  return { added, removed };
}

export function computeSnapshotDiff(
  ticketKey: string,
  before: TicketSnapshot,
  after: TicketSnapshot,
): SnapshotDiffResult {
  const metaFields: [string, string, string][] = [
    ["Status", before.status || before.metadata.status || "", after.status || after.metadata.status || ""],
    ["Issue Type", before.metadata.issueType || "", after.metadata.issueType || ""],
    ["Priority", before.metadata.priority || "", after.metadata.priority || ""],
    ["Assignee", before.metadata.assignee || "", after.metadata.assignee || ""],
    ["Reporter", before.metadata.reporter || "", after.metadata.reporter || ""],
    ["Sprint", before.metadata.sprint || "", after.metadata.sprint || ""],
    ["Parent", before.metadata.parentKey || "", after.metadata.parentKey || ""],
    ["Fix Versions", (before.metadata.fixVersions || []).join(", "), (after.metadata.fixVersions || []).join(", ")],
    ["Components", (before.metadata.components || []).join(", "), (after.metadata.components || []).join(", ")],
    ["Labels", (before.metadata.labels || []).join(", "), (after.metadata.labels || []).join(", ")],
    ["Due Date", before.metadata.dueDate || "", after.metadata.dueDate || ""],
    ["Story Points", before.metadata.storyPoints || "", after.metadata.storyPoints || ""],
  ];

  const metaChanges: FieldChangeItem[] = [];
  for (const [field, prevVal, nextVal] of metaFields) {
    if (prevVal.trim() !== nextVal.trim()) {
      metaChanges.push({ field, before: prevVal.trim() || "(empty)", after: nextVal.trim() || "(empty)" });
    }
  }

  const summaryChanged = before.summary.trim() !== after.summary.trim();
  const descriptionDiff = diffTextLines(before.descriptionMd, after.descriptionMd);
  const descChanged = descriptionDiff.some((d) => d.type !== "same");
  const commentDiff = diffComments(before.comments, after.comments);
  const relDiff = diffRelationLists(before.relations, after.relations);

  const beforeAttMap = new Map(before.attachmentsMeta.map((a) => [a.fileName, a]));
  const afterAttMap = new Map(after.attachmentsMeta.map((a) => [a.fileName, a]));
  const attachmentsAdded = [...afterAttMap.keys()].filter((n) => !beforeAttMap.has(n));
  const attachmentsRemoved = [...beforeAttMap.keys()].filter((n) => !afterAttMap.has(n));
  const attachmentsModified: { fileName: string; beforeSha?: string; afterSha?: string }[] = [];
  for (const [name, afterAtt] of afterAttMap.entries()) {
    const beforeAtt = beforeAttMap.get(name);
    if (!beforeAtt || afterAtt.isVideo || beforeAtt.isVideo) continue;
    const shaChanged = Boolean(beforeAtt.sha256 && afterAtt.sha256 && beforeAtt.sha256 !== afterAtt.sha256);
    const sizeChanged = Boolean(
      beforeAtt.sizeLabel && afterAtt.sizeLabel && beforeAtt.sizeLabel !== afterAtt.sizeLabel,
    );
    if (shaChanged || (!beforeAtt.sha256 && !afterAtt.sha256 && sizeChanged)) {
      attachmentsModified.push({
        fileName: name,
        ...(beforeAtt.sha256 ? { beforeSha: beforeAtt.sha256.slice(0, 12) } : {}),
        ...(afterAtt.sha256 ? { afterSha: afterAtt.sha256.slice(0, 12) } : {}),
      });
    }
  }

  const badges: string[] = [];
  if (summaryChanged) badges.push("Summary edited");
  const statusChange = metaChanges.find((c) => c.field === "Status");
  if (statusChange) badges.push(`Status: ${statusChange.before} -> ${statusChange.after}`);
  else if (metaChanges.length > 0) badges.push(`${metaChanges.length} field(s) updated`);
  if (descChanged) badges.push("Description edited");
  if (commentDiff.added.length > 0) badges.push(`+${commentDiff.added.length} comment(s)`);
  if (commentDiff.edited.length > 0) badges.push(`${commentDiff.edited.length} comment(s) edited`);
  if (commentDiff.deleted.length > 0) badges.push(`${commentDiff.deleted.length} comment(s) removed`);
  if (relDiff.added.length > 0) badges.push(`+${relDiff.added.length} link(s)`);
  if (attachmentsAdded.length > 0) badges.push(`+${attachmentsAdded.length} attachment(s)`);
  if (attachmentsModified.length > 0) badges.push(`${attachmentsModified.length} attachment(s) replaced`);
  if (attachmentsRemoved.length > 0) badges.push(`-${attachmentsRemoved.length} attachment(s) removed`);

  const hasChanges =
    summaryChanged ||
    metaChanges.length > 0 ||
    descChanged ||
    commentDiff.added.length > 0 ||
    commentDiff.edited.length > 0 ||
    commentDiff.deleted.length > 0 ||
    relDiff.added.length > 0 ||
    relDiff.removed.length > 0 ||
    attachmentsAdded.length > 0 ||
    attachmentsModified.length > 0 ||
    attachmentsRemoved.length > 0;

  return {
    ticketKey,
    fromRevision: before.revision,
    toRevision: after.revision,
    hasChanges,
    summaryBadges: badges,
    summaryChanged,
    beforeSummary: before.summary,
    afterSummary: after.summary,
    metaChanges,
    descriptionDiff,
    commentDiff,
    relationsAdded: relDiff.added,
    relationsRemoved: relDiff.removed,
    attachmentsAdded,
    attachmentsModified,
    attachmentsRemoved,
  };
}
