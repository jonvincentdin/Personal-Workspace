import { FileText, Plus, ArrowLeftRight, Settings2 } from "lucide-react";
import { ContextPill } from "../ui";

export default function AssistantContextBar({
  pageContext,
  isCurrentDocAttached,
  onAttachCurrentDoc,
  aiEngine,
  aiAvailable,
  isOffline,
  providers,
  switchingEngine,
  onSwitchEngine,
  onOpenSettings,
}) {
  const canToggleEngine =
    !isOffline &&
    !providers?.aiManagedByHost &&
    Boolean(providers?.cloudAiConfigured) &&
    Boolean(providers?.kosmosConfigured);

  const engineLabel = isOffline
    ? "Offline"
    : aiAvailable
      ? aiEngine === "kosmos"
        ? "Kosmos"
        : (providers?.aiCloudProvider || providers?.aiProvider || "Cloud AI")
            .toString()
            .replace(/^./, (c) => c.toUpperCase())
      : "Built-in";

  const dotClass = isOffline
    ? "offline"
    : aiAvailable
      ? ""
      : "builtin";

  return (
    <div className="pw-assistant-context-bar" aria-label="Current page context">
      <div className="pw-assistant-context-left">
        <ContextPill
          label={pageContext.pillLabel}
          icon={pageContext.activeDoc ? FileText : undefined}
        />
        {pageContext.activeDoc && !isCurrentDocAttached && (
          <button
            type="button"
            className="pw-assistant-attach-current"
            onClick={() => onAttachCurrentDoc(pageContext.activeDoc.id)}
            title={`Attach ${pageContext.activeDoc.name} to AI context`}
          >
            <Plus size={12} />
            <span>Attach</span>
          </button>
        )}
      </div>

      <button
        type="button"
        className="pw-assistant-engine-pill"
        disabled={switchingEngine}
        onClick={() => {
          if (canToggleEngine) {
            onSwitchEngine(aiEngine === "kosmos" ? "cloud" : "kosmos");
          } else {
            onOpenSettings();
          }
        }}
        title={
          canToggleEngine
            ? `Switch to ${aiEngine === "kosmos" ? "Cloud AI" : "Kosmos (Local)"}`
            : "Configure AI engine & connectors in Settings"
        }
      >
        <span className={`pw-assistant-engine-dot ${dotClass}`} aria-hidden="true" />
        <span>{switchingEngine ? "Switching…" : engineLabel}</span>
        {canToggleEngine ? (
          <ArrowLeftRight size={11} aria-hidden="true" />
        ) : (
          <Settings2 size={11} aria-hidden="true" />
        )}
      </button>
    </div>
  );
}
