import { useCallback, useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { motion } from "motion/react";
import {
  Mail,
  ArrowLeft,
  Paperclip,
  ArrowUpRight,
  RefreshCw,
  ChevronRight,
  Download,
} from "lucide-react";
import { useStore } from "./Store";
import { emails } from "../data/fixtures";
import { api } from "../lib/apiClient";
import { FADE_FAST } from "../lib/motion";
import {
  Button,
  IconButton,
  Badge,
  PageTitle,
  Toolbar,
  SearchField,
  Empty,
  Modal,
  download,
} from "./ui";

export default function Inbox() {
  const { view } = useParams();
  const navigate = useNavigate();
  const store = useStore() || {};
  const { data, notify, providers, serverConnected } = store;
  const safeNotify = notify || (() => {});
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState(null);
  const [attachment, setAttachment] = useState(null);
  const [loading, setLoading] = useState(false);
  const [liveMessages, setLiveMessages] = useState([]);
  const [hasLoadedLive, setHasLoadedLive] = useState(false);
  const [accountErrors, setAccountErrors] = useState([]);

  const googleAccounts = data?.driveAccounts || [];
  const connections = data?.connections || {};
  const offline = Boolean(data?.settings?.offline);
  const googleOAuthConfigured = Boolean(providers?.googleOAuthConfigured);
  const profileFirstName = (data?.profile?.name || "Jon").split(" ")[0];

  const accountKeyParam = view?.startsWith("account-")
    ? decodeURIComponent(view.slice("account-".length))
    : null;
  const activeAccount = accountKeyParam
    ? googleAccounts.find((a) => a.key === accountKeyParam) || null
    : null;
  const getAccountDisplayName = (acc, fallbackIndex = 1) => {
    if (!acc) return `Google Account ${fallbackIndex}`;
    if (acc.label && !acc.label.includes("@")) return acc.label;
    if (acc.email) return acc.email.split("@")[0];
    return `Google Account ${fallbackIndex}`;
  };
  const connected = activeAccount
    ? true
    : googleAccounts.length > 0 ||
      Object.entries(connections).some(
        ([k, v]) => k.startsWith("gmail") && v,
      );

  const loadMessages = useCallback(async () => {
    if (!serverConnected || offline || !connected) return;
    try {
      setLoading(true);
      const res = await api.getMailMessages();
      setLiveMessages(Array.isArray(res?.data) ? res.data : []);
      setAccountErrors(Array.isArray(res?.errors) ? res.errors : []);
      setHasLoadedLive(true);
    } catch (err) {
      setAccountErrors([
        {
          email: "Gmail",
          reason: err?.message || "Could not reach Gmail API.",
        },
      ]);
    } finally {
      setLoading(false);
    }
  }, [serverConnected, offline, connected]);

  useEffect(() => {
    const id = setTimeout(() => {
      loadMessages();
    }, 0);
    return () => clearTimeout(id);
  }, [loadMessages]);

  const sourceMessages =
    connected && hasLoadedLive
      ? liveMessages
      : liveMessages.length
        ? liveMessages
        : emails || [];
  const searchLower = search.toLowerCase();
  const rows = sourceMessages.filter(
    (m) =>
      (!activeAccount ||
        m.accountKey === activeAccount.key ||
        (activeAccount.email &&
          m.accountEmail?.toLowerCase() === activeAccount.email.toLowerCase())) &&
      (view !== "unread" || m.unread) &&
      (view !== "attachments" || m.attachment) &&
      (!offline || m.cached) &&
      `${m.subject || ""} ${m.sender || ""} ${m.snippet || ""}`
        .toLowerCase()
        .includes(searchLower),
  );

  const activeAccountIndex = activeAccount
    ? Math.max(
        1,
        googleAccounts.findIndex((a) => a.key === activeAccount.key) + 1,
      )
    : 1;
  const title = activeAccount
    ? getAccountDisplayName(activeAccount, activeAccountIndex)
    : view === "unread"
      ? "Unread"
      : view === "attachments"
        ? "Attachments"
        : "All Inboxes";

  async function refresh() {
    if (offline) {
      safeNotify("Offline mode: only cached messages are available.");
      return;
    }
    if (!googleOAuthConfigured) {
      safeNotify("Gmail sign-in is unavailable on this deployment.");
      return;
    }
    await loadMessages();
    safeNotify("Inbox refreshed from Gmail API");
  }

  return (
    <>
      <PageTitle title={title} description="A quiet place to catch up.">
        <Button
          icon={RefreshCw}
          disabled={loading || offline}
          onClick={refresh}
        >
          {loading ? "Refreshing…" : "Refresh"}
        </Button>
      </PageTitle>
      <div className="pw-inbox-source">
        <Badge>Read-only inbox</Badge>
        <span>
          {googleOAuthConfigured
            ? "Focused reading mode · Unread state is preserved"
            : "Gmail sign-in is unavailable on this deployment."}
        </span>
      </div>
      {accountErrors.length > 0 && (
        <div
          className="pw-notice pw-row-wrap"
          role="status"
          style={{ marginTop: 12 }}
        >
          <span>
            <strong>Some mailboxes need attention:</strong>{" "}
            {accountErrors.map((e) => `${e.email}: ${e.reason}`).join(" · ")}
          </span>
          <Button
            kind="text"
            className="sm"
            onClick={() => navigate("/settings?section=connected-apps")}
          >
            Open Connected Apps
          </Button>
        </div>
      )}
      {activeAccount && (
        <div className="pw-list-surface" style={{ marginTop: 14 }}>
          <div className="pw-account-strip">
            <span className={`pw-account-dot account-${activeAccountIndex}`} />
            <div>
              <strong>
                {getAccountDisplayName(activeAccount, activeAccountIndex)}
              </strong>
              <p>
                {googleOAuthConfigured
                  ? "Authorized read-only mailbox · Managed in Settings → Connected Apps"
                  : "Google OAuth not configured"}
              </p>
            </div>
            <Badge tone="teal">Connected</Badge>
            <Button
              className="sm"
              onClick={() => navigate("/settings?section=connected-apps")}
            >
              Manage in Settings
            </Button>
          </div>
        </div>
      )}
      <Toolbar>
        <SearchField
          value={search}
          onChange={setSearch}
          placeholder="Search this inbox…"
        />
        <span className="pw-muted pw-tabular">
          {rows.length} {view === "attachments" ? "attachments" : "threads"}
          {offline ? " · Cached only" : ""}
        </span>
      </Toolbar>
      {!connected ? (
        <Empty
          icon={Mail}
          title={
            googleOAuthConfigured
              ? "No Gmail account connected."
              : "Gmail is unavailable."
          }
          text={
            googleOAuthConfigured
              ? "Connect your Gmail account with read-only scope to view messages."
              : undefined
          }
          helperAction={
            googleOAuthConfigured
              ? {
                  label: "Open Connected Apps",
                  onClick: () => navigate("/settings?section=connected-apps"),
                }
              : undefined
          }
        />
      ) : view === "attachments" ? (
        <motion.div
          key="attachments"
          className="pw-list-surface"
          initial={{ opacity: 0, y: 4 }}
          animate={{ opacity: 1, y: 0 }}
          transition={FADE_FAST}
        >
          {rows.length ? (
            rows.map((m) => (
              <div className="pw-attachment-row" key={m.id}>
                <Paperclip size={18} strokeWidth={1.75} />
                <div>
                  <strong>{m.attachment}</strong>
                  <p className="pw-tabular">
                    {m.sender} · Account {m.account || 1}
                    {m.time ? ` · ${m.time}` : ""}
                  </p>
                </div>
                <Button className="sm" onClick={() => setAttachment(m)}>
                  View
                </Button>
                <IconButton
                  label={`Download ${m.attachment}`}
                  onClick={() =>
                    download(
                      m.attachment,
                      `Attachment for ${m.subject || "message"}\n\n${m.body || ""}`,
                    )
                  }
                >
                  <Download size={16} />
                </IconButton>
              </div>
            ))
          ) : (
            <Empty
              icon={Paperclip}
              title="No attachments found."
              text="Messages with attachments will appear here."
            />
          )}
        </motion.div>
      ) : (
        <motion.div
          key={view || "all-inboxes"}
          className={`pw-email-layout ${selected ? "has-reader" : ""}`}
          initial={{ opacity: 0, y: 4 }}
          animate={{ opacity: 1, y: 0 }}
          transition={FADE_FAST}
        >
          <section className="pw-email-list" aria-label="Email threads">
            {rows.length ? (
              rows.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  className={`pw-email-row ${selected?.id === m.id ? "selected" : ""} ${m.unread ? "unread" : ""}`}
                  onClick={() => setSelected(m)}
                >
                  <div className={`pw-sender-avatar account-${m.account || 1}`}>
                    {m.initial}
                  </div>
                  <div>
                    <div className="pw-row-between">
                      <strong>{m.sender}</strong>
                      <small className="pw-tabular">{m.time}</small>
                    </div>
                    <h3>{m.subject}</h3>
                    <p>{m.snippet}</p>
                    <span>
                      <span
                        className={`pw-account-dot account-${m.account || 1}`}
                      />{" "}
                      {m.accountLabel && !m.accountLabel.includes("@")
                        ? m.accountLabel
                        : m.accountEmail
                          ? m.accountEmail.split("@")[0]
                          : "Connected account"}
                      {m.attachment && <Paperclip size={12} />}
                    </span>
                  </div>
                  {m.unread && (
                    <span className="pw-unread-dot" aria-hidden="true" />
                  )}
                </button>
              ))
            ) : (
              <Empty
                icon={Mail}
                title="A little quiet in your inbox."
                text="No messages match this view."
              />
            )}
          </section>
          <section className="pw-email-reader" aria-label="Message reader">
            {selected ? (
              <motion.div
                key={selected.id}
                initial={{ opacity: 0, y: 4 }}
                animate={{ opacity: 1, y: 0 }}
                transition={FADE_FAST}
              >
                <div className="pw-email-reader-top">
                  <IconButton
                    label="Back to messages"
                    onClick={() => setSelected(null)}
                  >
                    <ArrowLeft size={18} />
                  </IconButton>
                  <Badge>Read-only</Badge>
                  <Button
                    kind="text"
                    icon={ArrowUpRight}
                    onClick={() =>
                      safeNotify("Message synced from connected Gmail account.")
                    }
                  >
                    Source details
                  </Button>
                </div>
                <h2>{selected.subject}</h2>
                <div className="pw-reader-sender">
                  <div
                    className={`pw-sender-avatar account-${selected.account || 1}`}
                  >
                    {selected.initial}
                  </div>
                  <div>
                    <strong>{selected.sender}</strong>
                    <p className="pw-tabular">
                      to {profileFirstName} · Account {selected.account || 1}
                    </p>
                  </div>
                  <small className="pw-tabular">{selected.time}</small>
                </div>
                <div className="pw-email-body">
                  {(selected.body || "").split("\n").map((p, i) => (
                    <p key={i}>{p || "\u00a0"}</p>
                  ))}
                </div>
                {selected.attachment && (
                  <button
                    type="button"
                    className="pw-reader-attachment"
                    onClick={() => setAttachment(selected)}
                  >
                    <Paperclip size={18} />
                    <span>
                      {selected.attachment}
                      <small>Saved attachment</small>
                    </span>
                    <ChevronRight size={17} />
                  </button>
                )}
                <p className="pw-reader-footnote">
                  Reading here does not change Gmail’s unread status.
                </p>
              </motion.div>
            ) : (
              <div className="pw-email-idle">
                <Mail size={36} strokeWidth={1.25} />
                <h2>A little time to catch up.</h2>
                <p>Choose a message to read it here.</p>
              </div>
            )}
          </section>
        </motion.div>
      )}
      {attachment && (
        <Modal
          title={attachment.attachment}
          onClose={() => setAttachment(null)}
        >
          <Badge>Attachment</Badge>
          <pre className="pw-attachment-content">{attachment.body || ""}</pre>
          <div className="pw-form-actions">
            <Button
              kind="primary"
              icon={Download}
              onClick={() =>
                download(attachment.attachment, attachment.body || "")
              }
            >
              Download local copy
            </Button>
          </div>
        </Modal>
      )}
    </>
  );
}
