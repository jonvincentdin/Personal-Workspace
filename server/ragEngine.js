const STOP_WORDS = new Set([
  "a", "an", "and", "are", "as", "at", "be", "by", "can", "could", "did", "do",
  "does", "for", "from", "get", "give", "got", "has", "have", "he", "her", "here",
  "his", "how", "i", "if", "in", "into", "is", "it", "its", "just", "let", "like",
  "me", "my", "no", "not", "of", "on", "or", "our", "out", "please", "say", "see",
  "she", "should", "show", "so", "some", "tell", "than", "that", "the", "their",
  "them", "then", "there", "these", "they", "this", "to", "up", "us", "was", "we",
  "were", "what", "when", "where", "which", "who", "why", "will", "with", "would",
  "you", "your", "about", "max", "badi", "doc", "docs", "document", "documents",
  "file", "files", "note", "notes", "library",
]);

export function extractDocumentText(file, draftOverride) {
  const raw =
    typeof draftOverride === "string"
      ? draftOverride
      : String(file?.content || "");
  const type = String(file?.type || "note").toLowerCase();

  if (type === "xlsx") {
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        return parsed
          .map((row) =>
            Array.isArray(row)
              ? row.map((cell) => String(cell ?? "").trim()).join(" | ")
              : String(row ?? ""),
          )
          .filter((line) => line.replace(/\|/g, "").trim().length > 0)
          .join("\n");
      }
    } catch {
      // fall through to raw string
    }
  }

  if (type === "note" || type === "docx") {
    return raw
      .replace(/<\s*\/?(h[1-6]|p|div|li|tr|br)\b[^>]*>/gi, "\n")
      .replace(/<\s*t[dh]\b[^>]*>/gi, " | ")
      .replace(/<[^>]+>/g, " ")
      .replace(/&nbsp;/gi, " ")
      .replace(/&amp;/gi, "&")
      .replace(/&lt;/gi, "<")
      .replace(/&gt;/gi, ">")
      .replace(/&quot;/gi, '"')
      .replace(/&#39;/gi, "'")
      .replace(/[ \t]+/g, " ")
      .replace(/\n{3,}/g, "\n\n")
      .trim();
  }

  if (type === "pdf" || type === "image") {
    const annText =
      file?.annotations && typeof file.annotations === "object"
        ? JSON.stringify(file.annotations)
        : "";
    const combined = [raw.trim(), annText && annText !== "{}" ? `Annotations: ${annText}` : ""]
      .filter(Boolean)
      .join("\n");
    return combined || `[${type.toUpperCase()} file: ${file?.name || "Untitled"}]`;
  }

  return raw.replace(/\r\n/g, "\n").trim();
}

export function chunkDocument(file, draftOverride, maxChunkChars = 750, overlap = 120) {
  const text = extractDocumentText(file, draftOverride);
  if (!text) return [];

  const paragraphs = text
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean);

  const chunks = [];
  let buffer = "";

  const flush = () => {
    if (!buffer.trim()) return;
    chunks.push({
      fileId: file.id,
      name: file.name || "Untitled",
      type: String(file.type || "note").toUpperCase(),
      folder: file.folder_name || file.folder || "Personal",
      chunkIndex: chunks.length,
      text: buffer.trim(),
    });
  };

  for (const para of paragraphs) {
    if (para.length > maxChunkChars) {
      flush();
      buffer = "";
      let start = 0;
      while (start < para.length) {
        const slice = para.slice(start, start + maxChunkChars).trim();
        if (slice) {
          chunks.push({
            fileId: file.id,
            name: file.name || "Untitled",
            type: String(file.type || "note").toUpperCase(),
            folder: file.folder_name || file.folder || "Personal",
            chunkIndex: chunks.length,
            text: slice,
          });
        }
        if (start + maxChunkChars >= para.length) break;
        start += Math.max(100, maxChunkChars - overlap);
      }
      continue;
    }

    if (buffer && buffer.length + para.length + 2 > maxChunkChars) {
      flush();
      const tail = buffer.slice(Math.max(0, buffer.length - overlap)).trim();
      buffer = tail ? `${tail}\n\n${para}` : para;
    } else {
      buffer = buffer ? `${buffer}\n\n${para}` : para;
    }
  }
  flush();
  return chunks;
}

function tokenize(text = "") {
  return String(text)
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, " ")
    .split(/\s+/)
    .filter((tok) => tok.length >= 2 && !STOP_WORDS.has(tok));
}

export function retrieveDocumentContext({
  query = "",
  files = [],
  pinnedDocIds = [],
  documentDrafts = {},
  maxChunks = 10,
  maxChars = 12000,
}) {
  const safePinnedIds = Array.isArray(pinnedDocIds)
    ? Array.from(new Set(pinnedDocIds.filter((id) => typeof id === "string" && id.trim())))
    : [];
  const pinnedSet = new Set(safePinnedIds);

  const activeFiles = (files || []).filter((f) => !f.deleted && !f.deleted_at);
  const allChunks = [];
  const fileMap = new Map();

  for (const file of activeFiles) {
    fileMap.set(file.id, file);
    const draft =
      documentDrafts && typeof documentDrafts === "object"
        ? documentDrafts[file.id]
        : undefined;
    const chunks = chunkDocument(file, draft);
    if (chunks.length) {
      allChunks.push(...chunks);
    } else if (pinnedSet.has(file.id)) {
      allChunks.push({
        fileId: file.id,
        name: file.name || "Untitled",
        type: String(file.type || "note").toUpperCase(),
        folder: file.folder_name || file.folder || "Personal",
        chunkIndex: 0,
        text: "(This document currently has no text content.)",
      });
    }
  }

  const queryTokens = tokenize(query);
  const queryLower = String(query || "").toLowerCase().trim();

  // Compute IDF across chunks
  const docFreq = new Map();
  const chunkTokensList = allChunks.map((chunk) => {
    const tokens = tokenize(`${chunk.name} ${chunk.folder} ${chunk.text}`);
    const unique = new Set(tokens);
    for (const tok of unique) {
      docFreq.set(tok, (docFreq.get(tok) || 0) + 1);
    }
    return tokens;
  });

  const totalChunks = Math.max(1, allChunks.length);
  const scoredChunks = allChunks.map((chunk, idx) => {
    const tokens = chunkTokensList[idx];
    const textLower = chunk.text.toLowerCase();
    const titleLower = chunk.name.toLowerCase();
    let score = 0;

    if (queryLower.length >= 4 && titleLower.includes(queryLower)) {
      score += 8;
    }
    if (queryLower.length >= 4 && queryLower.includes(titleLower) && titleLower.length >= 3) {
      score += 10;
    }

    for (const qt of queryTokens) {
      const tf = tokens.filter((t) => t === qt || (qt.length >= 4 && t.startsWith(qt))).length;
      if (tf > 0) {
        const idf = Math.log(1 + totalChunks / (1 + (docFreq.get(qt) || 0)));
        score += (1 + Math.log(tf)) * idf;
      }
      if (titleLower.includes(qt)) {
        score += 2.5;
      }
      if (textLower.includes(qt)) {
        score += 0.5;
      }
    }

    return {
      ...chunk,
      pinned: pinnedSet.has(chunk.fileId),
      score,
    };
  });

  const selected = [];
  let usedChars = 0;

  // 1. Always include pinned / explicitly brought documents first
  const pinnedChunks = scoredChunks.filter((c) => c.pinned);
  if (pinnedChunks.length) {
    // Group by pinned doc order, prioritize query-matching chunks if a doc is huge
    for (const docId of safePinnedIds) {
      const docChunks = pinnedChunks.filter((c) => c.fileId === docId);
      if (!docChunks.length) continue;
      const totalDocChars = docChunks.reduce((sum, c) => sum + c.text.length, 0);
      const ordered =
        totalDocChars <= 4500
          ? docChunks
          : [
              docChunks[0],
              ...docChunks
                .slice(1)
                .sort((a, b) => b.score - a.score)
                .slice(0, 4),
            ];
      for (const chunk of ordered) {
        if (usedChars + chunk.text.length > maxChars && selected.length > 0) {
          break;
        }
        selected.push(chunk);
        usedChars += chunk.text.length;
      }
    }
  }

  // 2. Auto-RAG: add top matching chunks from non-pinned documents
  const remainingSlots = Math.max(0, maxChunks - selected.length);
  if (remainingSlots > 0 && queryTokens.length > 0) {
    const autoMatches = scoredChunks
      .filter((c) => !c.pinned && c.score >= 1.8)
      .sort((a, b) => b.score - a.score)
      .slice(0, remainingSlots);
    for (const chunk of autoMatches) {
      if (usedChars + chunk.text.length > maxChars) break;
      selected.push(chunk);
      usedChars += chunk.text.length;
    }
  }

  // Build formatted RAG context block + deduplicated source citations
  const sourceMap = new Map();
  const blocks = [];
  for (const chunk of selected) {
    const tag = chunk.pinned ? "Brought by user" : "Auto-retrieved from All Documents";
    blocks.push(
      `[Document id:${chunk.fileId} | "${chunk.name}" (${chunk.type} · ${chunk.folder} · ${tag})]\n${chunk.text}`,
    );
    if (!sourceMap.has(chunk.fileId)) {
      sourceMap.set(chunk.fileId, {
        id: chunk.fileId,
        name: chunk.name,
        type: chunk.type,
        folder: chunk.folder,
        pinned: chunk.pinned,
        excerpt: chunk.text.slice(0, 180).trim(),
        path: `/workspace/editor/${chunk.fileId}`,
      });
    }
  }

  return {
    contextBlock: blocks.join("\n\n---\n\n"),
    sources: Array.from(sourceMap.values()),
    selectedChunks: selected,
    hasPinnedDocs: safePinnedIds.some((id) => fileMap.has(id)),
  };
}

export function buildDeterministicRagAnswer({ query = "", ragResult, companion = "max" }) {
  const { selectedChunks = [], sources = [] } = ragResult || {};
  if (!selectedChunks.length || !sources.length) return null;

  const name = companion === "badi" ? "Badi" : "Max";
  const docNames = sources.map((s) => `“${s.name}”`).join(", ");
  const topExcerpts = selectedChunks.slice(0, 3).map((c) => {
    const clean = c.text.replace(/\s+/g, " ").trim();
    const snippet = clean.length > 260 ? `${clean.slice(0, 257)}…` : clean;
    return `• ${c.name}: ${snippet}`;
  });

  const isSummary = /\b(summar|overview|tl;?dr|key point|explain|read|review|what(?:'s| is) in|analyze)\b/i.test(
    query,
  );
  const intro = isSummary
    ? `Here’s what I found in ${docNames}:`
    : `Based on ${docNames}, here are the most relevant passages:`;

  return {
    reply: `${intro}\n\n${topExcerpts.join("\n\n")}\n\nTap any source below to jump straight into the document, or ask ${name} to turn it into tasks or a summary note.`,
    sources,
  };
}
