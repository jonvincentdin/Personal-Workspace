import {
  ArrowRight,
  ArrowUpRight,
  FileText,
  BookOpen,
  CheckCircle2,
  RotateCcw,
} from "lucide-react";
import { Button } from "../ui";

export default function AssistantMessages({
  firstName,
  pageContext,
  messages,
  thinking,
  proposal,
  result,
  onSelectPrompt,
  onNavigate,
  onUndoResult,
}) {
  const showEmptyState = messages.length === 0 && !proposal && !result;

  return (
    <>
      {showEmptyState && (
        <div className="pw-assistant-greeting">
          <h3>How can I help, {firstName}?</h3>
          <p>{pageContext.summary}</p>
          <div className="pw-assistant-prompts" role="list" aria-label="Suggested prompts">
            {(pageContext.quickPrompts || []).slice(0, 3).map((prompt) => (
              <button
                key={prompt}
                type="button"
                className="pw-assistant-prompt-chip"
                onClick={() => onSelectPrompt(prompt)}
              >
                {prompt}
              </button>
            ))}
          </div>
        </div>
      )}

      {messages.length > 0 && (
        <div className="pw-chat-stream">
          {messages.map((m, i) => (
            <div
              key={i}
              className={`pw-chat-message ${m.role} ${m.table ? "has-table" : ""}`}
            >
              <div className="pw-chat-message-meta">
                <span>{m.role === "user" ? "You" : "Folio AI"}</span>
              </div>

              {m.attachedDocs?.length > 0 && (
                <div className="pw-msg-attached-docs">
                  {m.attachedDocs.map((doc) => (
                    <button
                      key={doc.id}
                      type="button"
                      className="pw-source-chip subtle"
                      onClick={() => onNavigate(doc.path)}
                    >
                      <FileText size={12} aria-hidden="true" />
                      <span>{doc.name}</span>
                    </button>
                  ))}
                </div>
              )}

              {m.images?.length > 0 ? (
                <div className="pw-chat-images">
                  {m.images.map((im, idx) => (
                    <img
                      key={idx}
                      src={im.dataUrl}
                      alt={im.name || `Attached image ${idx + 1}`}
                      className="pw-chat-image"
                    />
                  ))}
                </div>
              ) : m.image ? (
                <img
                  src={m.image}
                  alt={m.imageName || "Attached image"}
                  className="pw-chat-image"
                />
              ) : null}

              <p>{m.text}</p>

              {m.sources?.length > 0 && (
                <div className="pw-msg-sources">
                  <span>Sources</span>
                  <div className="pw-msg-sources-list">
                    {m.sources.map((src) => (
                      <button
                        key={src.id}
                        type="button"
                        className="pw-source-chip"
                        onClick={() =>
                          onNavigate(src.path || `/workspace/editor/${src.id}`)
                        }
                      >
                        <BookOpen size={12} aria-hidden="true" />
                        <span>{src.name}</span>
                        <ArrowUpRight size={12} aria-hidden="true" />
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {m.table && (
                <div className="pw-chat-table-card">
                  <div className="pw-chat-table-head">
                    <strong>{m.table.title}</strong>
                    <span>
                      {(m.table.rows || []).length}{" "}
                      {(m.table.rows || []).length === 1 ? "item" : "items"}
                    </span>
                  </div>
                  {m.table.rows?.length ? (
                    <div className="pw-chat-table-scroll">
                      <table className="pw-chat-table">
                        <thead>
                          <tr>
                            {m.table.columns.map((col, ci) => (
                              <th key={ci}>{col}</th>
                            ))}
                            <th aria-label="Open" />
                          </tr>
                        </thead>
                        <tbody>
                          {m.table.rows.map((row, ri) => (
                            <tr
                              key={ri}
                              className={row.path ? "clickable" : ""}
                              onClick={() => {
                                if (row.path) onNavigate(row.path);
                              }}
                            >
                              {(row.cells || []).map((cell, ci) => (
                                <td key={ci}>{cell}</td>
                              ))}
                              <td className="pw-chat-table-arrow">
                                {row.path && <ArrowUpRight size={14} />}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  ) : (
                    <p className="pw-chat-table-empty">No records found yet.</p>
                  )}
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {thinking && (
        <div className="pw-thinking" role="status" aria-live="polite">
          <span>Thinking</span>
          <span className="pw-thinking-dots" aria-hidden="true">
            <span />
            <span />
            <span />
          </span>
        </div>
      )}

      {result && (
        <div className="pw-action-result" role="status" aria-live="polite">
          <span className="pw-action-result-icon" aria-hidden="true">
            <CheckCircle2 size={16} />
          </span>
          <div className="pw-action-result-body">
            <strong>{result.title}</strong>
            <div className="pw-action-result-actions">
              <Button
                type="button"
                kind="text"
                className="sm"
                onClick={() => onNavigate(result.path)}
              >
                Open <ArrowRight size={13} />
              </Button>
              <Button
                type="button"
                kind="text"
                className="sm"
                icon={RotateCcw}
                onClick={onUndoResult}
              >
                Undo
              </Button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
