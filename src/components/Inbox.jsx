import { useState } from "react";
import { useParams } from "react-router-dom";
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
  const { data, commit, notify } = useStore();
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState(null);
  const [attachment, setAttachment] = useState(null);
  const [error, setError] = useState(false);
  const [loading, setLoading] = useState(false);
  const account = view?.startsWith("gmail-account-")
    ? Number(view.split("-").at(-1))
    : null;
  const connected = account ? data.connections["gmail" + account] : true;
  const allEmails = [
    ...emails,
    ...(data.settings.extraGmail || []).map((a, i) => ({
      id: "extra" + i,
      account: i + 3,
      sender: "Personal Workspace",
      initial: "P",
      subject: "Welcome to your new inbox",
      snippet: "Your connected account is ready.",
      body: "This mailbox view is connected and ready for reading.",
      time: "Just now",
      unread: true,
      cached: true,
    })),
  ];
  const rows = allEmails.filter(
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
  function refresh() {
    if (data.settings.offline) {
      notify("Offline mode: only cached messages are available.");
      return;
    }
    setLoading(true);
    setTimeout(() => {
      setLoading(false);
      notify("Inbox refreshed");
    }, 650);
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
          Focused reading mode · Unread state is preserved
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
                  : data.settings.extraGmail?.[account - 3] || "Connected account"}
            </strong>
            <p>
              {account === 1
                ? "jon@example.com"
                : account === 2
                  ? "jon.study@example.com"
                  : "additional-account@example.com"}
            </p>
          </div>
          <Badge>{connected ? "Connected" : "Disconnected"}</Badge>
          <Button
            onClick={() => {
              commit(
                connected
                  ? "Account disconnected"
                  : "Account reconnected",
                (d) => ({
                  ...d,
                  connections: {
                    ...d.connections,
                    ["gmail" + account]: !connected,
                  },
                }),
              );
              setSelected(null);
            }}
          >
            {connected ? "Disconnect" : "Reconnect"}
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
      {error ? (
        <Empty
          title="This account needs attention."
          text="Connection permission expired. Your other inboxes are still available."
        >
          <Button
            onClick={() => {
              setError(false);
              notify("Connection renewed");
            }}
          >
            Reconnect
          </Button>
        </Empty>
      ) : !connected ? (
        <Empty
          title="This account is resting."
          text="Reconnect the account to view its messages."
        />
      ) : view === "attachments" ? (
        <div className="pw-list-surface">
          {rows.map((m) => (
            <div className="pw-attachment-row" key={m.id}>
              <Paperclip size={20} />
              <div>
                <strong>{m.attachment}</strong>
                <p>
                  {m.sender} · Account {m.account} · Saved locally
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
          ))}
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
                text="Try another view or a different search."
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
                      notify(
                        "Message synced from connected Gmail account.",
                      )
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
                    <p>to Jon · Account {selected.account}</p>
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
