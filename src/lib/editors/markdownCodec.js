function escapeHtml(text) {
  return String(text ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function unescapeHtml(text) {
  return String(text ?? "")
    .replace(/&nbsp;/gi, " ")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&amp;/gi, "&");
}

function sanitizeUrl(url) {
  const trimmed = String(url ?? "").trim();
  if (/^(https?:|mailto:|tel:|\/|#)/i.test(trimmed)) return trimmed;
  return "#";
}

function renderInlineMarkdownToHtml(raw) {
  const codeSpans = [];
  let working = String(raw ?? "").replace(/`([^`]+)`/g, (_, code) => {
    const token = `@@PWCODESPAN${codeSpans.length}@@`;
    codeSpans.push(`<code>${escapeHtml(code)}</code>`);
    return token;
  });

  working = escapeHtml(working);

  // Links: [label](url)
  working = working.replace(/\[([^\]]+)\]\(([^)]+)\)/g, (_, label, url) => {
    const safe = escapeHtml(sanitizeUrl(unescapeHtml(url)));
    return `<a href="${safe}">${label}</a>`;
  });

  // Strikethrough: ~~text~~
  working = working.replace(/~~([^~]+)~~/g, "<s>$1</s>");

  // Bold: **text** or __text__
  working = working.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
  working = working.replace(/__([^_]+)__/g, "<strong>$1</strong>");

  // Italic: *text*
  working = working.replace(/(^|[^*])\*([^*\n]+)\*(?!\*)/g, "$1<em>$2</em>");

  // Restore inline code spans
  working = working.replace(/@@PWCODESPAN(\d+)@@/g, (_, idx) => codeSpans[Number(idx)] || "");
  return working;
}

function splitTableRow(line) {
  let trimmed = line.trim();
  if (trimmed.startsWith("|")) trimmed = trimmed.slice(1);
  if (trimmed.endsWith("|")) trimmed = trimmed.slice(0, -1);
  return trimmed.split("|").map((cell) => cell.trim());
}

function isTableSeparatorLine(line) {
  const trimmed = line.trim();
  if (!trimmed.includes("|") && !/^[-:\s|]+$/.test(trimmed)) return false;
  const cells = splitTableRow(trimmed);
  return cells.length > 0 && cells.every((c) => /^:?-{2,}:?$/.test(c));
}

export function markdownToHtml(markdownText) {
  const normalized = String(markdownText ?? "").replace(/\r\n?/g, "\n");
  if (!normalized.trim()) return "";

  const lines = normalized.split("\n");
  const out = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];

    // Blank lines
    if (!line.trim()) {
      i++;
      continue;
    }

    // Fenced code block ```lang
    const fenceMatch = /^```([^\s`]*)\s*$/.exec(line.trim());
    if (fenceMatch) {
      const lang = fenceMatch[1] || "";
      const codeLines = [];
      i++;
      while (i < lines.length && !/^```\s*$/.test(lines[i].trim())) {
        codeLines.push(lines[i]);
        i++;
      }
      if (i < lines.length) i++; // consume closing ```
      const cls = lang ? ` class="language-${escapeHtml(lang)}"` : "";
      out.push(`<pre><code${cls}>${escapeHtml(codeLines.join("\n"))}</code></pre>`);
      continue;
    }

    // Headings # .. ### (also support ####..###### gracefully)
    const headingMatch = /^(#{1,6})\s+(.+)$/.exec(line);
    if (headingMatch) {
      const level = Math.min(6, headingMatch[1].length);
      out.push(`<h${level}>${renderInlineMarkdownToHtml(headingMatch[2].trim())}</h${level}>`);
      i++;
      continue;
    }

    // Horizontal rule
    if (/^\s*(?:---+|\*\*\*+|___+)\s*$/.test(line)) {
      out.push("<hr />");
      i++;
      continue;
    }

    // Blockquote
    if (/^\s*>\s?/.test(line)) {
      const quoteLines = [];
      while (i < lines.length && /^\s*>\s?/.test(lines[i])) {
        quoteLines.push(lines[i].replace(/^\s*>\s?/, ""));
        i++;
      }
      out.push(
        `<blockquote><p>${quoteLines.map((l) => renderInlineMarkdownToHtml(l)).join("<br />")}</p></blockquote>`,
      );
      continue;
    }

    // Pipe table (header + separator + body rows)
    if (
      line.includes("|") &&
      i + 1 < lines.length &&
      isTableSeparatorLine(lines[i + 1])
    ) {
      const headers = splitTableRow(line);
      i += 2; // skip header and separator
      const bodyRows = [];
      while (i < lines.length && lines[i].includes("|") && lines[i].trim() !== "") {
        bodyRows.push(splitTableRow(lines[i]));
        i++;
      }
      const thead = `<thead><tr>${headers.map((h) => `<th>${renderInlineMarkdownToHtml(h)}</th>`).join("")}</tr></thead>`;
      const tbody = bodyRows.length
        ? `<tbody>${bodyRows
            .map(
              (r) =>
                `<tr>${headers
                  .map((_, idx) => `<td>${renderInlineMarkdownToHtml(r[idx] ?? "")}</td>`)
                  .join("")}</tr>`,
            )
            .join("")}</tbody>`
        : "";
      out.push(`<table>${thead}${tbody}</table>`);
      continue;
    }

    // Task list: - [ ] or - [x]
    if (/^\s*[-*]\s+\[[ xX]\]\s+/.test(line)) {
      const items = [];
      while (i < lines.length && /^\s*[-*]\s+\[[ xX]\]\s+/.test(lines[i])) {
        const m = /^\s*[-*]\s+\[([ xX])\]\s+(.*)$/.exec(lines[i]);
        const checked = m[1].toLowerCase() === "x";
        items.push(
          `<li data-type="taskItem" data-checked="${checked ? "true" : "false"}"><label><input type="checkbox"${checked ? " checked" : ""} /><span></span></label><div><p>${renderInlineMarkdownToHtml(m[2])}</p></div></li>`,
        );
        i++;
      }
      out.push(`<ul data-type="taskList">${items.join("")}</ul>`);
      continue;
    }

    // Bullet list: - or *
    if (/^\s*[-*]\s+/.test(line)) {
      const items = [];
      while (
        i < lines.length &&
        /^\s*[-*]\s+/.test(lines[i]) &&
        !/^\s*[-*]\s+\[[ xX]\]\s+/.test(lines[i])
      ) {
        const text = lines[i].replace(/^\s*[-*]\s+/, "");
        items.push(`<li><p>${renderInlineMarkdownToHtml(text)}</p></li>`);
        i++;
      }
      out.push(`<ul>${items.join("")}</ul>`);
      continue;
    }

    // Ordered list: 1.
    if (/^\s*\d+\.\s+/.test(line)) {
      const items = [];
      while (i < lines.length && /^\s*\d+\.\s+/.test(lines[i])) {
        const text = lines[i].replace(/^\s*\d+\.\s+/, "");
        items.push(`<li><p>${renderInlineMarkdownToHtml(text)}</p></li>`);
        i++;
      }
      out.push(`<ol>${items.join("")}</ol>`);
      continue;
    }

    // Paragraph (collect consecutive non-special lines)
    const paraLines = [];
    while (
      i < lines.length &&
      lines[i].trim() !== "" &&
      !/^```/.test(lines[i].trim()) &&
      !/^#{1,6}\s+/.test(lines[i]) &&
      !/^\s*(?:---+|\*\*\*+|___+)\s*$/.test(lines[i]) &&
      !/^\s*>\s?/.test(lines[i]) &&
      !/^\s*[-*]\s+/.test(lines[i]) &&
      !/^\s*\d+\.\s+/.test(lines[i]) &&
      !(lines[i].includes("|") && i + 1 < lines.length && isTableSeparatorLine(lines[i + 1]))
    ) {
      paraLines.push(lines[i]);
      i++;
    }
    out.push(`<p>${paraLines.map((l) => renderInlineMarkdownToHtml(l)).join("<br />")}</p>`);
  }

  return out.join("\n");
}

// Lightweight zero-DOM HTML parser for Node & Browser
const VOID_TAGS = new Set(["br", "hr", "img", "input", "meta", "link"]);

function parseAttrs(attrString) {
  const attrs = {};
  const re = /([a-zA-Z0-9_:-]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;
  let m;
  while ((m = re.exec(attrString))) {
    const key = m[1].toLowerCase();
    const val = m[2] ?? m[3] ?? m[4] ?? "";
    attrs[key] = unescapeHtml(val);
  }
  return attrs;
}

function parseHtmlNodes(html) {
  const root = { type: "root", children: [] };
  const stack = [root];
  const tokenRe = /<(\/?)([a-zA-Z0-9-]+)([^>]*)>|([^<]+)/g;
  let m;

  while ((m = tokenRe.exec(html))) {
    const current = stack[stack.length - 1];
    if (m[4] !== undefined) {
      current.children.push({ type: "text", text: unescapeHtml(m[4]) });
      continue;
    }
    const isClose = m[1] === "/";
    const tag = m[2].toLowerCase();
    const attrStr = m[3] || "";
    const selfClosing = /\/\s*$/.test(attrStr) || VOID_TAGS.has(tag);

    if (isClose) {
      for (let idx = stack.length - 1; idx >= 1; idx--) {
        if (stack[idx].tag === tag) {
          stack.length = idx;
          break;
        }
      }
      continue;
    }

    const node = {
      type: "element",
      tag,
      attrs: parseAttrs(attrStr.replace(/\/\s*$/, "")),
      children: [],
    };
    current.children.push(node);
    if (!selfClosing) {
      stack.push(node);
    }
  }
  return root;
}

function getRawText(node) {
  if (!node) return "";
  if (node.type === "text") return node.text;
  if (node.tag === "br") return "\n";
  return (node.children || []).map(getRawText).join("");
}

function inlineChildrenToMd(children) {
  return (children || []).map(nodeToInlineMd).join("");
}

function nodeToInlineMd(node) {
  if (!node) return "";
  if (node.type === "text") {
    return node.text.replace(/\s*\n\s*/g, " ");
  }
  const inner = inlineChildrenToMd(node.children);
  switch (node.tag) {
    case "br":
      return "\n";
    case "strong":
    case "b":
      return inner ? `**${inner}**` : "";
    case "em":
    case "i":
      return inner ? `*${inner}*` : "";
    case "s":
    case "del":
    case "strike":
      return inner ? `~~${inner}~~` : "";
    case "code":
      return `\`${getRawText(node)}\``;
    case "a": {
      const href = node.attrs.href || "";
      return `[${inner || href}](${href})`;
    }
    case "input":
    case "label":
      return "";
    case "p":
    case "div":
    case "span":
      return inner;
    default:
      return inner;
  }
}

function findFirstChild(node, tag) {
  for (const ch of node.children || []) {
    if (ch.type === "element" && ch.tag === tag) return ch;
    if (ch.type === "element") {
      const nested = findFirstChild(ch, tag);
      if (nested) return nested;
    }
  }
  return null;
}

function collectElements(node, tag, acc = []) {
  for (const ch of node.children || []) {
    if (ch.type === "element") {
      if (ch.tag === tag) acc.push(ch);
      else collectElements(ch, tag, acc);
    }
  }
  return acc;
}

function listItemText(li) {
  const parts = [];
  for (const ch of li.children || []) {
    if (ch.type === "element" && (ch.tag === "label" || ch.tag === "input")) {
      continue;
    }
    if (ch.type === "element" && (ch.tag === "p" || ch.tag === "div" || ch.tag === "span")) {
      const t = inlineChildrenToMd(ch.children).trim();
      if (t) parts.push(t);
    } else {
      const t = nodeToInlineMd(ch).trim();
      if (t) parts.push(t);
    }
  }
  return parts.join(" ").trim();
}

function blockToMarkdown(node) {
  if (!node) return "";
  if (node.type === "text") {
    const trimmed = node.text.trim();
    return trimmed || "";
  }

  switch (node.tag) {
    case "h1":
      return `# ${inlineChildrenToMd(node.children).trim()}`;
    case "h2":
      return `## ${inlineChildrenToMd(node.children).trim()}`;
    case "h3":
      return `### ${inlineChildrenToMd(node.children).trim()}`;
    case "h4":
      return `#### ${inlineChildrenToMd(node.children).trim()}`;
    case "h5":
      return `##### ${inlineChildrenToMd(node.children).trim()}`;
    case "h6":
      return `###### ${inlineChildrenToMd(node.children).trim()}`;
    case "hr":
      return "---";
    case "p": {
      const text = inlineChildrenToMd(node.children).trim();
      return text;
    }
    case "pre": {
      const codeNode = findFirstChild(node, "code");
      const cls = codeNode?.attrs?.class || "";
      const langMatch = /language-([a-zA-Z0-9_+-]+)/.exec(cls);
      const lang = langMatch ? langMatch[1] : "";
      const codeText = getRawText(codeNode || node).replace(/\n$/, "");
      return `\`\`\`${lang}\n${codeText}\n\`\`\``;
    }
    case "blockquote": {
      const innerBlocks = [];
      for (const ch of node.children || []) {
        const b = blockToMarkdown(ch);
        if (b) innerBlocks.push(b);
      }
      const combined = innerBlocks.length
        ? innerBlocks.join("\n")
        : inlineChildrenToMd(node.children).trim();
      return combined
        .split("\n")
        .map((line) => `> ${line}`)
        .join("\n");
    }
    case "ul": {
      const isTaskList = node.attrs["data-type"] === "taskList";
      const items = (node.children || []).filter(
        (ch) => ch.type === "element" && ch.tag === "li",
      );
      return items
        .map((li) => {
          const isTaskItem = isTaskList || li.attrs["data-type"] === "taskItem";
          const txt = listItemText(li);
          if (isTaskItem) {
            const inputNode = findFirstChild(li, "input");
            const checked =
              li.attrs["data-checked"] === "true" ||
              (inputNode && Object.prototype.hasOwnProperty.call(inputNode.attrs, "checked"));
            return `- [${checked ? "x" : " "}] ${txt}`;
          }
          return `- ${txt}`;
        })
        .join("\n");
    }
    case "ol": {
      const items = (node.children || []).filter(
        (ch) => ch.type === "element" && ch.tag === "li",
      );
      return items.map((li, idx) => `${idx + 1}. ${listItemText(li)}`).join("\n");
    }
    case "table": {
      const trs = collectElements(node, "tr");
      if (!trs.length) return "";
      const rows = trs.map((tr) =>
        (tr.children || [])
          .filter((ch) => ch.type === "element" && (ch.tag === "th" || ch.tag === "td"))
          .map((cell) => inlineChildrenToMd(cell.children).replace(/\s+/g, " ").trim()),
      );
      const colCount = Math.max(...rows.map((r) => r.length), 1);
      const pad = (r) =>
        Array.from({ length: colCount }, (_, idx) => (r[idx] ?? "").replace(/\|/g, "\\|"));
      const header = pad(rows[0]);
      const sep = Array.from({ length: colCount }, () => "---");
      const lines = [
        `| ${header.join(" | ")} |`,
        `| ${sep.join(" | ")} |`,
        ...rows.slice(1).map((r) => `| ${pad(r).join(" | ")} |`),
      ];
      return lines.join("\n");
    }
    default: {
      const inner = (node.children || []).map(blockToMarkdown).filter(Boolean);
      return inner.join("\n\n");
    }
  }
}

export function htmlToMarkdown(html) {
  const input = String(html ?? "").trim();
  if (!input) return "";
  const root = parseHtmlNodes(input);
  const blocks = [];
  for (const child of root.children) {
    const md = blockToMarkdown(child);
    if (md) blocks.push(md);
  }
  return blocks.join("\n\n").trim();
}
