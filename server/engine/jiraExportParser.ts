import { htmlStringToMarkdown } from "../../shared/htmlToMarkdown.ts";
import { normalizeRelationType, normalizeTicketKey } from "../../shared/relationExtractor.ts";
import type { JiraIngestPayload, TicketComment, TicketRelationInput } from "../../shared/types.ts";

function decodeXmlEntities(text: string): string {
  return text
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'");
}

function readTagValue(block: string, tag: string): string {
  const re = new RegExp(`<${tag}(?:\\s+[^>]*)?>([\\s\\S]*?)<\\/${tag}>`, "i");
  const m = re.exec(block);
  return m ? decodeXmlEntities(m[1]).trim() : "";
}

function readAllTagValues(block: string, tag: string): string[] {
  const re = new RegExp(`<${tag}(?:\\s+[^>]*)?>([\\s\\S]*?)<\\/${tag}>`, "gi");
  const out: string[] = [];
  let m: RegExpExecArray | null;
  while ((m = re.exec(block)) !== null) {
    const val = decodeXmlEntities(m[1]).trim();
    if (val) out.push(val);
  }
  return out;
}

/**
 * Parses official Jira Cloud RSS/XML Issue Exports into normalized JiraIngestPayload records.
 */
export function parseJiraXmlExport(xmlText: string): JiraIngestPayload[] {
  const itemMatches = xmlText.match(/<item\b[\s\S]*?<\/item>/gi) ?? [];
  const results: JiraIngestPayload[] = [];

  for (const item of itemMatches) {
    const rawKey = readTagValue(item, "key");
    if (!rawKey) continue;
    const ticketKey = normalizeTicketKey(rawKey);
    const link = readTagValue(item, "link");
    let siteHost = "";
    try {
      siteHost = link ? new URL(link).host : "";
    } catch {
      siteHost = "";
    }

    const summary = readTagValue(item, "summary") || readTagValue(item, "title").replace(`[${ticketKey}]`, "").trim();
    const rawDesc = readTagValue(item, "description");
    const descriptionMd = /<[a-z][\s\S]*>/i.test(rawDesc)
      ? htmlStringToMarkdown(rawDesc)
      : rawDesc;

    const status = readTagValue(item, "status");
    const priority = readTagValue(item, "priority");
    const issueType = readTagValue(item, "type");
    const assignee = readTagValue(item, "assignee");
    const reporter = readTagValue(item, "reporter");
    const parentKey = readTagValue(item, "parent");
    const fixVersions = readAllTagValues(item, "fixVersion");
    const components = readAllTagValues(item, "component");
    const labels = readAllTagValues(item, "label");
    const created = readTagValue(item, "created");
    const updated = readTagValue(item, "updated");
    const due = readTagValue(item, "due");

    const comments: TicketComment[] = [];
    const commentMatches = item.match(/<comment\b[\s\S]*?<\/comment>/gi) ?? [];
    commentMatches.forEach((cBlock, idx) => {
      const idAttr = /\bid=["']([^"']+)["']/i.exec(cBlock)?.[1];
      const authorAttr = /\bauthor=["']([^"']+)["']/i.exec(cBlock)?.[1] || "Unknown";
      const createdAttr = /\bcreated=["']([^"']+)["']/i.exec(cBlock)?.[1] || "";
      const bodyRaw = decodeXmlEntities(cBlock.replace(/^<comment\b[^>]*>/i, "").replace(/<\/comment>$/i, "")).trim();
      const bodyMd = /<[a-z][\s\S]*>/i.test(bodyRaw) ? htmlStringToMarkdown(bodyRaw) : bodyRaw;
      comments.push({
        id: idAttr || `xml-comment-${idx + 1}`,
        author: authorAttr,
        createdAt: createdAttr,
        bodyMd,
      });
    });

    const relations: TicketRelationInput[] = [];
    const linkTypeBlocks = item.match(/<issuelinktype\b[\s\S]*?<\/issuelinktype>/gi) ?? [];
    for (const lt of linkTypeBlocks) {
      const baseName = readTagValue(lt, "name") || "Relates";
      for (const dirTag of ["outwardlinks", "inwardlinks"]) {
        const dirBlock = new RegExp(`<${dirTag}[^>]*>([\\s\\S]*?)<\\/${dirTag}>`, "i").exec(lt);
        if (!dirBlock) continue;
        const dirDesc = /\bdescription=["']([^"']+)["']/i.exec(dirBlock[0])?.[1] || baseName;
        const keys = readAllTagValues(dirBlock[1], "issuekey");
        for (const k of keys) {
          relations.push({
            targetKey: normalizeTicketKey(k),
            relationType: normalizeRelationType(dirDesc),
            relationLabel: dirDesc,
            origin: "jira_link",
          });
        }
      }
    }

    for (const subKey of readAllTagValues(item, "subtask")) {
      relations.push({
        targetKey: normalizeTicketKey(subKey),
        relationType: "parent_of",
        relationLabel: "Subtask",
        origin: "parent_subtask",
      });
    }

    const attachmentBlocks = item.match(/<attachment\b[^>]*\/?>/gi) ?? [];
    const attachments = attachmentBlocks
      .map((tag) => {
        const name = /\bname=["']([^"']+)["']/i.exec(tag)?.[1];
        if (!name) return null;
        const sizeVal = Number(/\bsize=["'](\d+)["']/i.exec(tag)?.[1] || "0");
        const createdAttr = /\bcreated=["']([^"']+)["']/i.exec(tag)?.[1] || "";
        return {
          fileName: decodeXmlEntities(name),
          sizeBytes: Number.isFinite(sizeVal) ? sizeVal : 0,
          addedAt: createdAttr,
          sourceSection: "attachments" as const,
        };
      })
      .filter((x): x is NonNullable<typeof x> => Boolean(x));

    results.push({
      ticketKey,
      siteHost,
      jiraUrl: link,
      summary,
      descriptionMd,
      metadata: {
        issueType,
        status,
        priority,
        assignee,
        reporter,
        sprint: "",
        parentKey: parentKey ? normalizeTicketKey(parentKey) : "",
        fixVersions,
        components,
        labels,
        dueDate: due,
        storyPoints: "",
        jiraCreatedAt: created,
        jiraUpdatedAt: updated,
        customFields: {},
      },
      comments,
      relations,
      attachments,
      capturedFrom: "xml_import",
    });
  }

  return results;
}
