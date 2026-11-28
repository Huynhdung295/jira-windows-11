import { htmlStringToMarkdown } from "../../shared/htmlToMarkdown.ts";
import {
  isValidTicketKey,
  normalizeRelationType,
  normalizeTicketKey,
} from "../../shared/relationExtractor.ts";
import type {
  AttachmentIngestInput,
  JiraIngestPayload,
  TicketComment,
  TicketRelationInput,
} from "../../shared/types.ts";

const VIDEO_EXT_RE = /\.(mp4|mov|webm|avi|mkv|m4v|flv|wmv|mpeg|mpg|3gp|ogv)(?:$|\?)/i;

function textOf(el: Element | null | undefined): string {
  return (el?.textContent ?? "").replace(/\s+/g, " ").trim();
}

export function detectTicketKeyFromUrl(href: string): string | null {
  try {
    const u = new URL(href);
    const selected = u.searchParams.get("selectedIssue");
    if (selected && isValidTicketKey(selected)) return normalizeTicketKey(selected);
    const browseMatch = /\/browse\/([A-Z][A-Z0-9_]{1,14}-\d{1,7})\b/i.exec(u.pathname);
    if (browseMatch) return normalizeTicketKey(browseMatch[1]);
    const issueNavMatch = /\/issues\/([A-Z][A-Z0-9_]{1,14}-\d{1,7})\b/i.exec(u.pathname);
    if (issueNavMatch) return normalizeTicketKey(issueNavMatch[1]);
  } catch {
    // ignore malformed url
  }
  return null;
}

export function resolveActiveIssueRoot(doc: Document = document): HTMLElement | null {
  const candidates = [
    doc.querySelector('[role="dialog"] [data-testid="issue.views.issue-details.issue-layout.issue-layout"]'),
    doc.querySelector('[aria-label="Panel"] [data-testid="issue.views.issue-details.issue-layout.issue-layout"]'),
    doc.querySelector('[data-testid="issue.views.issue-details.issue-layout.issue-layout"]'),
  ];
  for (const c of candidates) {
    if (c instanceof HTMLElement) return c;
  }
  return null;
}

export function detectActiveTicketKey(doc: Document = document, href = location.href): string | null {
  const root = resolveActiveIssueRoot(doc);
  if (root) {
    const keyEl = root.querySelector(
      '[data-testid="issue.views.issue-base.foundation.breadcrumbs.current-issue.item"]',
    );
    const keyText = textOf(keyEl);
    if (keyText && isValidTicketKey(keyText)) {
      return normalizeTicketKey(keyText);
    }
  }
  return detectTicketKeyFromUrl(href);
}

function sanitizeImageExt(name: string): string {
  const clean = name.replace(/[\\/:*?"<>|]+/g, "_").trim();
  if (!clean) return "image.png";
  return /\.[a-z0-9]{2,5}$/i.test(clean) ? clean : `${clean}.png`;
}

function isDecorativeImage(img: Element): boolean {
  const src = (img.getAttribute("src") || "").trim();
  if (!src || src.startsWith("data:image/svg")) return true;
  if (/\/(useravatar|emoticons?|avatars?)\b/i.test(src)) return true;
  if (img.closest('[data-testid*="avatar"], [data-testid*="emoji"], [data-testid*="icon"], .emoji, .user-avatar')) {
    return true;
  }
  const cls = (img.getAttribute("class") || "").toLowerCase();
  if (cls.includes("emoji") || cls.includes("avatar")) return true;
  const w = Number(img.getAttribute("width") || "0");
  const h = Number(img.getAttribute("height") || "0");
  if ((w > 0 && w <= 24) || (h > 0 && h <= 24)) return true;
  return false;
}

function extractInlineImagesFromClone(
  clone: HTMLElement,
  section: "description" | "comment",
  prefix: string,
  usedNames: Set<string>,
): AttachmentIngestInput[] {
  const images: AttachmentIngestInput[] = [];
  clone.querySelectorAll("img").forEach((img, idx) => {
    if (isDecorativeImage(img)) {
      img.remove();
      return;
    }
    const src = (img.getAttribute("src") || "").trim();
    const rawAlt = (img.getAttribute("alt") || "").trim();
    const mediaHolder = img.closest("[data-media-id], [data-node-type='media'], [data-testid*='media']");
    const mediaId =
      mediaHolder?.getAttribute("data-media-id") ||
      /\/file\/([0-9a-f-]{8,})\//i.exec(src)?.[1] ||
      undefined;

    const urlBase = (() => {
      try {
        const u = new URL(src, "https://atlassian.net");
        const seg = u.pathname.split("/").filter(Boolean).pop() || "";
        return /\.(png|jpe?g|gif|webp|bmp|svg)$/i.test(seg) ? decodeURIComponent(seg) : "";
      } catch {
        return "";
      }
    })();

    const candidate =
      rawAlt && !/^(image|thumbnail|img|attachment)$/i.test(rawAlt)
        ? rawAlt
        : urlBase || `${prefix}-${idx + 1}.png`;
    let fileName = sanitizeImageExt(candidate);
    if (usedNames.has(fileName.toLowerCase())) {
      const dot = fileName.lastIndexOf(".");
      const stem = dot > 0 ? fileName.slice(0, dot) : fileName;
      const ext = dot > 0 ? fileName.slice(dot) : ".png";
      let seq = 2;
      while (usedNames.has(`${stem}-${seq}${ext}`.toLowerCase())) seq++;
      fileName = `${stem}-${seq}${ext}`;
    }
    usedNames.add(fileName.toLowerCase());
    img.setAttribute("alt", fileName);
    img.setAttribute("src", src);

    images.push({
      fileName,
      mediaId,
      sourceUrl: src,
      sourceSection: section,
      isVideo: VIDEO_EXT_RE.test(src) || VIDEO_EXT_RE.test(fileName),
    });
  });
  return images;
}

function cleanDescriptionMarkdown(root: HTMLElement, usedNames: Set<string>): { md: string; inlineImages: AttachmentIngestInput[] } {
  const descEl = root.querySelector('[data-testid="issue.views.field.rich-text.description"]');
  if (!descEl) return { md: "", inlineImages: [] };

  const rendererEl = descEl.querySelector(".ak-renderer-document") || descEl;
  const clone = rendererEl.cloneNode(true) as HTMLElement;
  clone.querySelectorAll("button, .ds-line-number, [data-ds--line-number]").forEach((el) => el.remove());
  // Preserve multi-line Jira code blocks before converting HTML -> Markdown
  clone.querySelectorAll(".code-block").forEach((cb) => {
    const code = cb.querySelector("code");
    if (!code) return;
    const langMatch = /language-([a-z0-9_-]+)/i.exec(code.className || "");
    const rowNodes = code.querySelectorAll("[data-ds--code--row]");
    const text =
      rowNodes.length > 0
        ? Array.from(rowNodes)
            .map((r) => (r.textContent ?? "").replace(/\r?\n$/, ""))
            .join("\n")
        : code.textContent ?? "";
    const pre = clone.ownerDocument.createElement("pre");
    const c = clone.ownerDocument.createElement("code");
    if (langMatch?.[1]) c.className = `language-${langMatch[1]}`;
    c.textContent = text;
    pre.appendChild(c);
    cb.replaceWith(pre);
  });

  const inlineImages = extractInlineImagesFromClone(clone, "description", "spec-image", usedNames);

  return { md: htmlStringToMarkdown(clone.innerHTML), inlineImages };
}

function extractAttachments(root: HTMLElement, extraInline: AttachmentIngestInput[]): AttachmentIngestInput[] {
  const out: AttachmentIngestInput[] = [];
  const seen = new Set<string>();

  const pushAtt = (att: AttachmentIngestInput) => {
    const sig = `${att.mediaId || ""}|${att.fileName}|${att.sourceUrl || ""}`;
    if (seen.has(sig)) return;
    seen.add(sig);
    out.push(att);
  };

  const panel = root.querySelector('[data-testid="issue.views.issue-base.content.attachment.panel"]');
  if (panel) {
    // 1. Table/list view rows
    const cards = panel.querySelectorAll('[data-testid^="issue-attachments-table.ui.name-with-preview.card-"]');
    cards.forEach((card) => {
      const testId = card.getAttribute("data-testid") || "";
      const mediaId = testId.replace("issue-attachments-table.ui.name-with-preview.card-", "");
      const row = card.closest("tr, [role='row']") || card.parentElement?.parentElement;
      const hiddenName = textOf(
        row?.querySelector('[data-testid="issue-attachments-table.ui.name-with-preview.visually-hidden"]'),
      );
      const buttonLabel = row
        ?.querySelector('[data-testid="issue-attachments-table.ui.button"]')
        ?.getAttribute("aria-label")
        ?.replace(/^More actions for\s+/i, "")
        .trim();
      const img = row?.querySelector("img") || card.querySelector("img");
      const link = row?.querySelector('a[href*="attachment"], a[download]') as HTMLAnchorElement | null;
      const fileName = hiddenName || buttonLabel || img?.getAttribute("alt")?.trim() || `attachment-${mediaId || out.length + 1}`;
      const imgSrc = img?.getAttribute("src") || "";
      const sourceUrl = link?.href || imgSrc || "";
      const cellsText = Array.from(row?.querySelectorAll("td, [role='cell'], time") ?? []).map((c) => textOf(c));
      const sizeLabel = cellsText.find((t) => /\b\d+(?:\.\d+)?\s*(B|KB|MB|GB)\b/i.test(t)) || "";
      const addedAt = cellsText.find((t) => /\b\d{4}\b/.test(t)) || "";
      const isVideo = VIDEO_EXT_RE.test(fileName) || VIDEO_EXT_RE.test(sourceUrl);

      pushAtt({
        fileName,
        sizeLabel,
        addedAt,
        mediaId: mediaId || undefined,
        sourceUrl: isVideo ? undefined : sourceUrl || undefined,
        isVideo,
        sourceSection: "attachments",
      });
    });

    // 2. Fallback strip thumbnail cards if view mode is Grid/Strip
    if (cards.length === 0) {
      panel.querySelectorAll("img").forEach((img, idx) => {
        const src = img.getAttribute("src") || "";
        const fileName = img.getAttribute("alt")?.trim() || `attachment-${idx + 1}.png`;
        if (!src && !fileName) return;
        const isVideo = VIDEO_EXT_RE.test(fileName) || VIDEO_EXT_RE.test(src);
        pushAtt({
          fileName,
          sourceUrl: isVideo ? undefined : src || undefined,
          isVideo,
          sourceSection: "attachments",
        });
      });
    }
  }

  for (const inline of extraInline) {
    // Only skip if identical mediaId or sourceUrl already queued
    if (
      out.some(
        (x) =>
          (inline.mediaId && x.mediaId === inline.mediaId) ||
          (inline.sourceUrl && x.sourceUrl === inline.sourceUrl),
      )
    ) {
      continue;
    }
    pushAtt(inline);
  }

  return out;
}

function extractComments(
  root: HTMLElement,
  usedNames: Set<string>,
): {
  comments: TicketComment[];
  inlineImages: AttachmentIngestInput[];
  activeTab: string;
  hadCollapsedComments: boolean;
} {
  const activeTabBtn = root.querySelector('[data-testid^="issue-activity-feed.ui.buttons."][aria-selected="true"]');
  const activeTab = textOf(activeTabBtn) || "Comments";

  const showMoreBtn = Array.from(root.querySelectorAll("button")).find((b) =>
    /(view|show|load)\s+(\d+\s+)?(more|older)\s+comment/i.test(textOf(b)),
  );
  const hadCollapsedComments = Boolean(showMoreBtn);

  const inlineImages: AttachmentIngestInput[] = [];
  const comments: TicketComment[] = [];

  // Query real posted comment containers (NOT the "Add a comment..." composer `[data-testid="issue.activity.comment"]`)
  const rawCommentNodes = Array.from(
    root.querySelectorAll(
      '[data-testid^="issue-comment-base.ui.comment.ak-comment."], [data-testid^="comment-base-item-"], [id^="comment-"][data-testid*="comment"]',
    ),
  );
  const seenCommentEls = new Set<Element>();
  const nodes = rawCommentNodes.filter((el) => {
    if (el.closest('[data-testid="canned-comments.ui.ai-comments.ai-container"]')) return false;
    if (el.querySelector('[data-testid="canned-comments.common.ui.comment-text-area-placeholder.textarea"]')) {
      return false;
    }
    if (seenCommentEls.has(el)) return false;
    seenCommentEls.add(el);
    return true;
  });

  const byElement = new Map<Element, TicketComment>();
  const ordered: { el: Element; comment: TicketComment; parentEl: Element | null }[] = [];

  nodes.forEach((node, idx) => {
    const idAttr =
      node.getAttribute("data-comment-id") ||
      node.getAttribute("data-testid")?.split(".").pop() ||
      node.getAttribute("id") ||
      `dom-idx-${idx + 1}`;
    const authorEl =
      node.querySelector('[data-testid*="comment-author"], [data-testid*="profilecard"] span, h3') ||
      node.querySelector("a[href*='/people/'], strong");
    const author = textOf(authorEl) || "Unknown";

    const timeEl = node.querySelector("time, [datetime], [data-testid*='timestamp']");
    const createdAt = timeEl?.getAttribute("datetime") || textOf(timeEl) || "";

    const bodyEl =
      node.querySelector(".ak-renderer-document") ||
      node.querySelector('[data-testid*="comment-body"], [data-testid*="rich-text"]') ||
      node;
    const clone = bodyEl.cloneNode(true) as HTMLElement;
    // Strip any nested child comment threads before extracting the parent's body
    clone
      .querySelectorAll(
        '[data-testid^="issue-comment-base.ui.comment.ak-comment."], [data-testid^="comment-base-item-"], [id^="comment-"][data-testid*="comment"]',
      )
      .forEach((nested) => nested.remove());
    clone.querySelectorAll("button, .ds-line-number, [data-ds--line-number]").forEach((el) => el.remove());
    inlineImages.push(...extractInlineImagesFromClone(clone, "comment", `comment-${idx + 1}-img`, usedNames));

    const bodyMd = htmlStringToMarkdown(clone.innerHTML);
    if (bodyMd) {
      let parentEl: Element | null = node.parentElement;
      while (parentEl && !seenCommentEls.has(parentEl)) {
        parentEl = parentEl.parentElement;
      }
      const c: TicketComment = {
        id: idAttr,
        author,
        createdAt,
        bodyMd,
      };
      byElement.set(node, c);
      ordered.push({ el: node, comment: c, parentEl });
    }
  });

  for (const item of ordered) {
    const parentComment = item.parentEl ? byElement.get(item.parentEl) : undefined;
    if (parentComment) {
      item.comment.parentId = parentComment.id;
      parentComment.replies = parentComment.replies ?? [];
      parentComment.replies.push(item.comment);
    } else {
      comments.push(item.comment);
    }
  }

  return { comments, inlineImages, activeTab, hadCollapsedComments };
}

function extractRelations(root: HTMLElement, selfKey: string): TicketRelationInput[] {
  const rels: TicketRelationInput[] = [];
  const seen = new Set<string>();

  const addRel = (r: TicketRelationInput) => {
    const key = normalizeTicketKey(r.targetKey);
    if (!isValidTicketKey(key) || key === selfKey) return;
    const sig = `${key}::${r.relationType}`;
    if (seen.has(sig)) return;
    seen.add(sig);
    rels.push({ ...r, targetKey: key });
  };

  // 1. Subtasks container
  const subtasksBox = root.querySelector(
    '[data-testid^="issue-view-base.content.add-work-items.child-items"], [data-testid*="child-issues"]',
  );
  if (subtasksBox) {
    subtasksBox.querySelectorAll('a[href*="/browse/"]').forEach((a) => {
      const linkEl = a as HTMLAnchorElement;
      const targetKey = detectTicketKeyFromUrl(linkEl.href);
      if (!targetKey) return;
      const row = linkEl.closest('[role="listitem"], tr, [data-testid*="issue-line"]') || linkEl.parentElement?.parentElement;
      addRel({
        targetKey,
        targetSummary: textOf(linkEl) !== targetKey ? textOf(linkEl) : textOf(row).replace(targetKey, "").trim(),
        targetUrl: linkEl.href,
        relationType: "parent_of",
        relationLabel: "Subtask",
        origin: "parent_subtask",
      });
    });
  }

  // 2. Linked work items
  const linkedBox = root.querySelector(
    '[data-testid^="issue-view-base.content.add-work-items.linked-items"], [data-testid*="issue-links"]',
  );
  if (linkedBox) {
    const groups = linkedBox.querySelectorAll("section, [data-testid*='link-group'], [role='group']");
    const scanContainer = (container: Element, labelHint: string) => {
      container.querySelectorAll('a[href*="/browse/"]').forEach((a) => {
        const linkEl = a as HTMLAnchorElement;
        const targetKey = detectTicketKeyFromUrl(linkEl.href);
        if (!targetKey) return;
        const label = labelHint || "Relates to";
        addRel({
          targetKey,
          targetSummary: textOf(linkEl) !== targetKey ? textOf(linkEl) : "",
          targetUrl: linkEl.href,
          relationType: normalizeRelationType(label),
          relationLabel: label,
          origin: "jira_link",
        });
      });
    };

    if (groups.length > 0) {
      groups.forEach((grp) => {
        const heading = textOf(grp.querySelector("h2, h3, h4, [data-testid*='heading'], strong")) || "Relates to";
        scanContainer(grp, heading);
      });
    } else {
      scanContainer(linkedBox, "Relates to");
    }
  }

  return rels;
}

function readDetailFieldText(root: HTMLElement, labelPatterns: RegExp[]): string {
  const detailsBox = root.querySelector(
    '[data-testid="issue-view-layout-templates-views.ui.context.visible-hidden.ui.context-group.details-group"]',
  );
  if (!detailsBox) return "";
  for (const row of Array.from(detailsBox.children)) {
    const heading = textOf(row.querySelector('[data-testid^="issue-field-heading"], h3, label'));
    if (!labelPatterns.some((re) => re.test(heading))) continue;
    const raw = textOf(row).slice(heading.length).trim();
    if (/^(None|Add\b|Unassigned)/i.test(raw)) return "";
    return raw;
  }
  return "";
}

export function extractJiraIssueFromDocument(
  doc: Document = document,
  href = location.href,
): JiraIngestPayload | null {
  const root = resolveActiveIssueRoot(doc);
  const ticketKey = detectActiveTicketKey(doc, href);
  if (!root || !ticketKey) return null;

  const summary =
    textOf(root.querySelector('h1[data-testid="issue.views.issue-base.foundation.summary.heading"]')) ||
    textOf(root.querySelector("h1")) ||
    ticketKey;

  // Intentionally do NOT crawl Jira workflow status so local OPEN/IN PROGRESS/DONE state stays 100% isolated.
  const status = "";

  const issueTypeBtn = root.querySelector('[data-testid="issue.views.issue-base.foundation.change-issue-type.button"]');
  const issueType =
    issueTypeBtn?.querySelector("img")?.getAttribute("alt")?.trim() ||
    issueTypeBtn?.getAttribute("aria-label")?.replace(/-\s*Change work type/i, "").trim() ||
    "Task";

  const parentBreadcrumb = textOf(
    root.querySelector('[data-testid="issue.views.issue-base.foundation.breadcrumbs.add-parent.breadcrumb-add-parent"] a'),
  );
  const parentFieldVal = readDetailFieldText(root, [/^Parent$/i, /^Epic/i]);
  const parentKeyMatch = /\b([A-Z][A-Z0-9_]{1,14}-\d{1,7})\b/.exec(`${parentBreadcrumb} ${parentFieldVal}`);
  const parentKey = parentKeyMatch ? normalizeTicketKey(parentKeyMatch[1]) : "";

  const assignee = textOf(root.querySelector('[data-testid="issue.views.field.user.assignee"]')) || "Unassigned";
  const reporter = textOf(root.querySelector('[data-testid="issue.views.field.user.reporter"]'));
  const priority =
    textOf(root.querySelector('[data-testid="issue-field-priority-readview-full.ui.priority.wrapper"]')) ||
    textOf(root.querySelector('[data-testid="issue.issue-view-layout.issue-view-priority-field.priority"]')).replace(
      /^Priority\s*/i,
      "",
    );
  const sprint = textOf(
    root.querySelector('[data-testid="issue-field-sprint-readview-full.ui.sprint.sprint-content.view-sprint-content"]'),
  );

  const labelsRaw = textOf(root.querySelector('[data-testid="issue.views.issue-base.context.labels"]'))
    .replace(/^Labels\s*/i, "")
    .trim();
  const labels =
    labelsRaw && !/^Add labels|^None$/i.test(labelsRaw)
      ? labelsRaw.split(/\s+/).filter(Boolean)
      : [];

  const fixVersionsStr = readDetailFieldText(root, [/^Fix versions?$/i, /^Release/i]);
  const componentsStr = readDetailFieldText(root, [/^Components?$/i]);
  const dueDate = readDetailFieldText(root, [/^Due date$/i]);
  const storyPoints = readDetailFieldText(root, [/^Story point/i]);
  const jiraCreatedAt = textOf(root.querySelector('[data-testid="created-date.ui.read.meta-date"]'));
  const jiraUpdatedAt = textOf(root.querySelector('[data-testid="updated-date.ui.read.meta-date"]'));

  const usedImageNames = new Set<string>();
  const { md: descriptionMd, inlineImages: descImages } = cleanDescriptionMarkdown(root, usedImageNames);
  const { comments, inlineImages: commentImages, activeTab, hadCollapsedComments } = extractComments(root, usedImageNames);
  const attachments = extractAttachments(root, [...descImages, ...commentImages]);
  const relations = extractRelations(root, ticketKey);

  let siteHost = "";
  try {
    siteHost = new URL(href).host;
  } catch {
    siteHost = "";
  }

  return {
    ticketKey,
    siteHost,
    jiraUrl: siteHost ? `https://${siteHost}/browse/${ticketKey}` : href,
    summary,
    descriptionMd,
    metadata: {
      issueType,
      status,
      priority,
      assignee,
      reporter,
      sprint,
      parentKey,
      fixVersions: fixVersionsStr ? fixVersionsStr.split(",").map((s) => s.trim()).filter(Boolean) : [],
      components: componentsStr ? componentsStr.split(",").map((s) => s.trim()).filter(Boolean) : [],
      labels,
      dueDate,
      storyPoints,
      jiraCreatedAt,
      jiraUpdatedAt,
      customFields: {},
    },
    comments,
    relations,
    attachments,
    capturedFrom: "extension",
    activeActivityTab: activeTab,
    hadCollapsedComments,
  };
}

/**
 * Switches to the Comments tab (if currently on History/Worklog) and expands collapsed comments
 * before clipping so older QA/PM discussions are not missed.
 */
export async function ensureCommentsExpanded(doc: Document = document): Promise<void> {
  const root = resolveActiveIssueRoot(doc);
  if (!root) return;

  const commentsTab = root.querySelector('[data-testid="issue-activity-feed.ui.buttons.Comments"]') as HTMLElement | null;
  if (commentsTab && commentsTab.getAttribute("aria-selected") !== "true") {
    commentsTab.click();
    await new Promise((r) => setTimeout(r, 450));
  }

  for (let attempt = 0; attempt < 4; attempt++) {
    const btn = Array.from(root.querySelectorAll("button")).find((b) =>
      /(view|show|load)\s+(\d+\s+)?(more|older)\s+comment/i.test(textOf(b)),
    );
    if (!btn) break;
    btn.click();
    await new Promise((r) => setTimeout(r, 450));
  }
}
