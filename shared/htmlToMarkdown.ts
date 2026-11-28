/**
 * Clean HTML -> Markdown converter tuned for Jira Cloud AkRenderer DOM & official HTML exports.
 * Runs in both Browser Extension (DOM Element mode) and Node/tests (HTML string mode).
 */

function decodeEntities(text: string): string {
  return text
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'");
}

function collapseExcessNewlines(md: string): string {
  return md
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export function htmlStringToMarkdown(html: string): string {
  if (!html) return "";
  let s = html
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/<script[\s\S]*?<\/script>/gi, "")
    .replace(/<style[\s\S]*?<\/style>/gi, "")
    .replace(/<button[\s\S]*?<\/button>/gi, "");

  // Stash fenced code blocks so subsequent list-item whitespace normalization preserves code indentation/newlines
  const codePlaceholders: string[] = [];
  const stashCodeBlock = (lang: string, codeBody: string) => {
    const token = `__JCTRL_CODE_BLOCK_${codePlaceholders.length}__`;
    codePlaceholders.push(`\n\n\`\`\`${lang || ""}\n${codeBody.trimEnd()}\n\`\`\`\n\n`);
    return `\n\n${token}\n\n`;
  };

  // Jira AkRenderer multiline code blocks (<div class="code-block">...<code style="white-space:pre">...</code></div>)
  s = s.replace(
    /<div\b[^>]*class=["'][^"']*code-block[^"']*["'][^>]*>[\s\S]*?<code(?:[^>]*class=["'][^"']*language-([a-z0-9_-]*)[^"']*["'])?[^>]*>([\s\S]*?)<\/code>[\s\S]*?<\/div>(?:\s*<\/div>)*/gi,
    (_m, lang, inner) => {
      const normalizedRows = String(inner || "")
        .replace(/<span\b[^>]*data-ds--line-number[^>]*>[\s\S]*?<\/span>/gi, "")
        .replace(/<\/span>\s*<span\b[^>]*data-ds--code--row/gi, "\n<span data-ds--code--row")
        .replace(/<br\s*\/?>/gi, "\n")
        .replace(/<[^>]+>/g, "");
      return stashCodeBlock(lang || "", decodeEntities(normalizedRows));
    },
  );

  // Standard HTML <pre><code> blocks
  s = s.replace(
    /<pre[^>]*>(?:\s*<code(?:[^>]*class="[^"]*language-([a-z0-9_-]+)[^"]*")?[^>]*>)?([\s\S]*?)(?:<\/code>\s*)?<\/pre>/gi,
    (_m, lang, inner) => {
      const cleanCode = decodeEntities(String(inner || "").replace(/<[^>]+>/g, ""));
      return stashCodeBlock(lang || "", cleanCode);
    },
  );

  // Inline code
  s = s.replace(/<code[^>]*>([\s\S]*?)<\/code>/gi, (_m, inner) => {
    const clean = decodeEntities(String(inner).replace(/<[^>]+>/g, "")).trim();
    return clean ? `\`${clean}\`` : "";
  });

  // Headings
  for (let level = 1; level <= 6; level++) {
    const re = new RegExp(`<h${level}[^>]*>([\\s\\S]*?)<\\/h${level}>`, "gi");
    s = s.replace(re, (_m, inner) => `\n\n${"#".repeat(level)} ${decodeEntities(inner.replace(/<[^>]+>/g, "")).trim()}\n\n`);
  }

  // Images
  s = s.replace(/<img\b[^>]*>/gi, (tag) => {
    const altMatch = /alt=["']([^"']*)["']/i.exec(tag);
    const srcMatch = /src=["']([^"']*)["']/i.exec(tag);
    const alt = altMatch?.[1]?.trim() || "image";
    const src = srcMatch?.[1]?.trim() || "";
    if (!src) return alt ? `[Image: ${alt}]` : "";
    return `![${alt}](${src})`;
  });

  // Links
  s = s.replace(/<a\b[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi, (_m, href, inner) => {
    const text = decodeEntities(String(inner).replace(/<[^>]+>/g, "")).replace(/\s+/g, " ").trim();
    return text ? `[${text}](${href})` : href;
  });

  // Bold & Italic & Strike
  s = s.replace(/<(strong|b)\b[^>]*>([\s\S]*?)<\/\1>/gi, (_m, _t, inner) => {
    const clean = String(inner).trim();
    return clean ? `**${clean}**` : "";
  });
  s = s.replace(/<(em|i)\b[^>]*>([\s\S]*?)<\/\1>/gi, (_m, _t, inner) => {
    const clean = String(inner).trim();
    return clean ? `*${clean}*` : "";
  });
  s = s.replace(/<(del|s)\b[^>]*>([\s\S]*?)<\/\1>/gi, (_m, _t, inner) => {
    const clean = String(inner).trim();
    return clean ? `~~${clean}~~` : "";
  });

  // Tables
  s = s.replace(/<table\b[^>]*>([\s\S]*?)<\/table>/gi, (_m, tblInner) => {
    const rows: string[][] = [];
    const rowRe = /<tr\b[^>]*>([\s\S]*?)<\/tr>/gi;
    let rm: RegExpExecArray | null;
    while ((rm = rowRe.exec(String(tblInner))) !== null) {
      const cells: string[] = [];
      const cellRe = /<(?:th|td)\b[^>]*>([\s\S]*?)<\/(?:th|td)>/gi;
      let cm: RegExpExecArray | null;
      while ((cm = cellRe.exec(rm[1])) !== null) {
        cells.push(
          decodeEntities(cm[1].replace(/<br\s*\/?>/gi, " ").replace(/<[^>]+>/g, ""))
            .replace(/\s+/g, " ")
            .replace(/\|/g, "\\|")
            .trim(),
        );
      }
      if (cells.length > 0) rows.push(cells);
    }
    if (rows.length === 0) return "";
    const colCount = Math.max(...rows.map((r) => r.length));
    const padRow = (r: string[]) =>
      `| ${Array.from({ length: colCount }, (_, i) => r[i] ?? "").join(" | ")} |`;
    const sepRow = `| ${Array.from({ length: colCount }, () => "---").join(" | ")} |`;
    return `\n\n${padRow(rows[0])}\n${sepRow}\n${rows.slice(1).map(padRow).join("\n")}\n\n`;
  });

  // Lists & task items
  s = s.replace(/<li\b[^>]*>([\s\S]*?)<\/li>/gi, (_m, inner) => {
    const checked = /aria-checked=["']true["']|checked\b/i.test(String(inner));
    const isTask = /type=["']checkbox["']|taskItem/i.test(String(inner));
    const clean = decodeEntities(String(inner).replace(/<input[^>]*>/gi, "").replace(/<br\s*\/?>/gi, " "))
      .replace(/<\/?(?:ul|ol|p|div)[^>]*>/gi, " ")
      .replace(/<[^>]+>/g, "")
      .replace(/\s+/g, " ")
      .trim();
    if (!clean) return "";
    const prefix = isTask ? (checked ? "- [x] " : "- [ ] ") : "- ";
    return `\n${prefix}${clean}`;
  });

  s = s.replace(/<blockquote\b[^>]*>([\s\S]*?)<\/blockquote>/gi, (_m, inner) => {
    const clean = decodeEntities(String(inner).replace(/<[^>]+>/g, "")).trim();
    return clean
      ? `\n\n${clean
          .split(/\r?\n/)
          .map((l) => `> ${l.trim()}`)
          .join("\n")}\n\n`
      : "";
  });

  s = s
    .replace(/<hr\s*\/?>/gi, "\n\n---\n\n")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(?:p|div|section|article|ul|ol)>/gi, "\n\n")
    .replace(/<[^>]+>/g, "");

  codePlaceholders.forEach((block, idx) => {
    s = s.replace(`__JCTRL_CODE_BLOCK_${idx}__`, block);
  });

  return collapseExcessNewlines(decodeEntities(s));
}
