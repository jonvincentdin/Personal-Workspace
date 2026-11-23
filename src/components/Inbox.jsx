import { useCallback, useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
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
import {
  Button,
  IconButton,
  Badge,
  PageTitle,
  SearchField,
  Empty,
  Modal,
  download,
} from "./ui";

export default function Inbox() {
  const { view } = useParams();
  const navigate = useNavigate();
  const { data, commit, notify, providers, serverConnected } = useStore();
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState(null);
  const [attachment, setAttachment] = useState(null);
  const [loading, setLoading] = useState(false);
  const [liveMessages, setLiveMessages] = useState([]);

  const account = view?.startsWith("gmail-account-")
    ? Number(view.split("-").at(-1))
    : null;
  const connected = account
    ? Boolean(data.connections["gmail" + account])
    : Object.entries(data.connections).some(
        ([k, v]) => k.startsWith("gmail") && v,
      );

  const loadMessages = useCallback(async () => {
    if (!serverConnected || data.settings.offline || !connected) return;
    try {
      setLoading(true);
      const res = await api.getMailMessages();
      setLiveMessages(res.data || []);
    } catch {
      // Keep cached
    } finally {
      setLoading(false);
    }
  }, [serverConnected, data.settings.offline, connected]);

  useEffect(() => {
    const id = setTimeout(() => {
      loadMessages();
    }, 0);
    return () => clearTimeout(id);
  }, [loadMessages]);

  const sourceMessages = liveMessages.length ? liveMessages : emails;
  const rows = sourceMessages.filter(
    (m) =>
      (!account || m.account === account) &&
      (view !== "unread" || m.unread) &&
      (view !== "attachments" || m.attachment) &&
      data.connections["gmail" + m.account] &&
      (!data.settings.offline || m.cached) &&
      (m.subject + " " + m.sender + " " + m.snippet)
        .toLowerCase()
        .includes(search.toLowerCase()),
  );

  const title = account
    ? `Gmail Account ${account}`
    : view === "unread"
      ? "Unread"
      : view === "attachments"
        ? "Attachments"
        : "All Inboxes";

  async function refresh() {
    if (data.settings.offline) {
      notify("Offline mode: only cached messages are available.");
      return;
    }
    if (!providers.googleOAuthConfigured) {
      notify(
        "Google OAuth is not configured yet. Opening Settings → Connected Apps.",
      );
      navigate("/settings");
      return;
    }
    await loadMessages();
    notify("Inbox refreshed from Gmail API");
  }

  return (
    <>
      <PageTitle title={title} description="A quiet place to catch up.">
        <Button
          icon={RefreshCw}
          disabled={loading || data.settings.offline}
          onClick={refresh}
        >
          {loading ? "Refreshing…" : "Refresh"}
        </Button>
      </PageTitle>
      <div className="pw-inbox-source">
        <Badge>Read-only inbox</Badge>
        <span>
          {providers.googleOAuthConfigured
            ? "Focused reading mode · Unread state is preserved"
            : "OAuth setup required · Configure GOOGLE_CLIENT_ID in server/.env"}
        </span>
      </div>
      {account && (
        <div className="pw-account-strip">
          <span className={`pw-account-dot account-${account}`} />
          <div>
            <strong>
              {account === 1
                ? "Personal"
                : account === 2
                  ? "University"
                  : data.settings.extraGmail?.[account - 3] ||
                    `Account ${account}`}
            </strong>
            <p>
              {providers.googleOAuthConfigured
                ? connected
                  ? "Authorized read-only mailbox"
                  : "Not connected"
                : "Google OAuth not configured"}
            </p>
          </div>
          <Badge tone={connected ? "teal" : ""}>
            {connected ? "Connected" : "Not connected"}
          </Badge>
          <Button
            onClick={async () => {
              if (connected) {
                await api
                  .disconnectIntegration("gmail" + account)
                  .catch(() => {});
                commit("Account disconnected", (d) => ({
                  ...d,
                  connections: {
                    ...d.connections,
                    ["gmail" + account]: false,
                  },
                }));
                setSelected(null);
                return;
              }
              try {
                const res = await api.connectIntegration("gmail" + account);
                if (res?.data?.authUrl) {
                  window.location.href = res.data.authUrl;
                  return;
                }
                commit("Account connected", (d) => ({
                  ...d,
                  connections: {
                    ...d.connections,
                    ["gmail" + account]: true,
                  },
                }));
              } catch (err) {
                notify(err.message);
              }
            }}
          >
            {connected ? "Disconnect" : "Connect"}
          </Button>
        </div>
      )}
      <div className="pw-toolbar">
        <SearchField
          value={search}
          onChange={setSearch}
          placeholder="Search this inbox…"
        />
        <span className="pw-muted">
          {rows.length} {view === "attachments" ? "attachments" : "threads"}
          {data.settings.offline ? " · Cached only" : ""}
        </span>
      </div>
      {!connected ? (
        <Empty
          mascot="max/costumes/max_costume_emails_01.png"
          mascotAlt="Max with a mail pouch"
          title={
            providers.googleOAuthConfigured
              ? "No Gmail account connected."
              : "Gmail read-only OAuth not configured."
          }
          text={
            providers.googleOAuthConfigured
              ? "Connect your Gmail account with read-only scope to view messages."
              : "Set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET in server/.env to enable real read-only Gmail OAuth."
          }
          helperAction={{
            label: "Open Connected Apps",
            onClick: () => navigate("/settings"),
          }}
        />
      ) : view === "attachments" ? (
        <div className="pw-list-surface">
          {rows.length ? (
            rows.map((m) => (
              <div className="pw-attachment-row" key={m.id}>
                <Paperclip size={20} />
                <div>
                  <strong>{m.attachment}</strong>
                  <p>
                    {m.sender} · Account {m.account}
                  </p>
                </div>
                <Button onClick={() => setAttachment(m)}>View</Button>
                <IconButton
                  label={`Download ${m.attachment}`}
                  onClick={() =>
                    download(
                      m.attachment,
                      `Attachment for ${m.subject}\n\n${m.body}`,
                    )
                  }
                >
                  <Download size={18} />
                </IconButton>
              </div>
            ))
          ) : (
            <Empty
              title="No attachments found."
              text="Messages with attachments will appear here."
            />
          )}
        </div>
      ) : (
        <div className={`pw-email-layout ${selected ? "has-reader" : ""}`}>
          <section className="pw-email-list" aria-label="Email threads">
            {rows.length ? (
              rows.map((m) => (
                <button
                  key={m.id}
                  className={`pw-email-row ${selected?.id === m.id ? "selected" : ""} ${m.unread ? "unread" : ""}`}
                  onClick={() => setSelected(m)}
                >
                  <div className={`pw-sender-avatar account-${m.account}`}>
                    {m.initial}
                  </div>
                  <div>
                    <div className="pw-row-between">
                      <strong>{m.sender}</strong>
                      <small>{m.time}</small>
                    </div>
                    <h3>{m.subject}</h3>
                    <p>{m.snippet}</p>
                    <span>
                      <span className={`pw-account-dot account-${m.account}`} />{" "}
                      {m.account === 1
                        ? "Personal"
                        : m.account === 2
                          ? "University"
                          : "Connected account"}
                      {m.attachment && <Paperclip size={12} />}
                    </span>
                  </div>
                  {m.unread && <span className="pw-unread-dot" />}
                </button>
              ))
            ) : (
              <Empty
                title="A little quiet in your inbox."
                text="No messages match this view."
              />
            )}
          </section>
          <section className="pw-email-reader">
            {selected ? (
              <>
                <div className="pw-email-reader-top">
                  <IconButton
                    label="Back to messages"
                    onClick={() => setSelected(null)}
                  >
                    <ArrowLeft size={19} />
                  </IconButton>
                  <Badge>Read-only</Badge>
                  <Button
                    kind="text"
                    icon={ArrowUpRight}
                    onClick={() =>
                      notify("Message synced from connected Gmail account.")
                    }
                  >
                    Source details
                  </Button>
                </div>
                <h2>{selected.subject}</h2>
                <div className="pw-reader-sender">
                  <div
                    className={`pw-sender-avatar account-${selected.account}`}
                  >
                    {selected.initial}
                  </div>
                  <div>
                    <strong>{selected.sender}</strong>
                    <p>
                      to {(data.profile.name || "Jon").split(" ")[0]} · Account{" "}
                      {selected.account}
                    </p>
                  </div>
                  <small>{selected.time}</small>
                </div>
                <div className="pw-email-body">
                  {selected.body.split("\n").map((p, i) => (
                    <p key={i}>{p || "\u00a0"}</p>
                  ))}
                </div>
                {selected.attachment && (
                  <button
                    className="pw-reader-attachment"
                    onClick={() => setAttachment(selected)}
                  >
                    <Paperclip size={20} />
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
              </>
            ) : (
              <div className="pw-email-idle">
                <Mail size={38} strokeWidth={1} />
                <h2>A little time to catch up.</h2>
                <p>Choose a message to read it here.</p>
              </div>
            )}
          </section>
        </div>
      )}
      {attachment && (
        <Modal
          title={attachment.attachment}
          onClose={() => setAttachment(null)}
        >
          <Badge>Attachment</Badge>
          <pre className="pw-attachment-content">{attachment.body}</pre>
          <Button
            icon={Download}
            onClick={() => download(attachment.attachment, attachment.body)}
          >
            Download local copy
          </Button>
        </Modal>
      )}
    </>
  );
}
