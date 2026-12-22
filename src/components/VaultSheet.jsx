import { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  Check,
  Copy,
  ExternalLink,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  Pencil,
  Plus,
  ShieldCheck,
  Trash2,
  X,
} from "lucide-react";
import { useStore } from "./Store";
import { Button, Empty, Field, IconButton, SearchField } from "./ui";
import { api } from "../lib/apiClient";
import { playDelete, playSuccess, playTap } from "../lib/soundEffects";

const EMPTY_DRAFT = {
  service: "",
  url: "",
  username: "",
  email: "",
  password: "",
  backupEmails: [],
};

function getBackupEmailsFromItem(item) {
  if (Array.isArray(item?.backupEmails) && item.backupEmails.length > 0) {
    return item.backupEmails.filter(Boolean);
  }
  if (item?.backupAccount) {
    return [item.backupAccount];
  }
  return [];
}

function CopyButton({ value, fieldKey, copiedKey, onCopy, label = "Copy" }) {
  const isCopied = copiedKey === fieldKey;
  return (
    <button
      type="button"
      className={`pw-vault-copy-btn ${isCopied ? "copied" : ""}`}
      aria-label={isCopied ? "Copied" : label}
      onClick={() => onCopy(value, fieldKey)}
      disabled={!value}
    >
      {isCopied ? <Check size={13} /> : <Copy size={13} />}
      <span>{isCopied ? "Copied" : "Copy"}</span>
    </button>
  );
}

export default function VaultSheet({ onClose }) {
  const { data, serverConnected, setServerConnected } = useStore();
  const [step, setStep] = useState("pin"); // "pin" | "open"
  const [pin, setPin] = useState("");
  const [password, setPassword] = useState("");
  const [unlocking, setUnlocking] = useState(false);
  const [error, setError] = useState("");

  const [items, setItems] = useState([]);
  const [query, setQuery] = useState("");
  const [selectedId, setSelectedId] = useState("");
  const [mobileDetailOpen, setMobileDetailOpen] = useState(false);

  const [mode, setMode] = useState("view"); // "view" | "create" | "edit"
  const [draft, setDraft] = useState(EMPTY_DRAFT);
  const [saving, setSaving] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState("");

  const [revealPassword, setRevealPassword] = useState(false);
  const [copiedKey, setCopiedKey] = useState("");
  const copyTimerRef = useRef(null);
  const revealTimerRef = useRef(null);
  const lastActiveRef = useRef(0);

  // Resume already-unlocked server Vault session when reopening the modal
  useEffect(() => {
    if (data?.settings?.offline) return undefined;
    let active = true;
    (async () => {
      try {
        const statusRes = await api.getVaultStatus();
        if (!active || !statusRes?.data?.unlocked) return;
        const itemsRes = await api.getVaultItems();
        if (!active) return;
        const loaded = itemsRes?.data || [];
        setServerConnected?.(true);
        setItems(loaded);
        setSelectedId((prev) => prev || loaded[0]?.id || "");
        setStep("open");
      } catch {
        // Stay on PIN screen if session is locked or unreachable
      }
    })();
    return () => {
      active = false;
    };
  }, [data?.settings?.offline, setServerConnected]);

  // Keep Vault session alive while the user is actively interacting inside Private Vault
  useEffect(() => {
    if (step !== "open") return undefined;
    lastActiveRef.current = Date.now();
    const markActive = () => {
      lastActiveRef.current = Date.now();
    };
    const events = ["pointerdown", "keydown", "input", "focus", "scroll"];
    events.forEach((evt) =>
      window.addEventListener(evt, markActive, { passive: true, capture: true }),
    );
    const keepaliveTimer = window.setInterval(() => {
      if (document.visibilityState !== "visible") return;
      if (Date.now() - lastActiveRef.current <= 5 * 60 * 1000) {
        api.touchVault().catch(() => {});
      }
    }, 4 * 60 * 1000);
    return () => {
      events.forEach((evt) =>
        window.removeEventListener(evt, markActive, { capture: true }),
      );
      window.clearInterval(keepaliveTimer);
    };
  }, [step]);

  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.key === "Escape") onClose?.();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      clearTimeout(copyTimerRef.current);
      clearTimeout(revealTimerRef.current);
    };
  }, [onClose]);

  const filteredItems = useMemo(() => {
    const q = query.trim().toLowerCase();
    return items.filter((item) => {
      if (!q) return true;
      const backups = getBackupEmailsFromItem(item).join(" ");
      return [item.service, item.username, item.email, item.url, backups]
        .join(" ")
        .toLowerCase()
        .includes(q);
    });
  }, [items, query]);

  const activeItem = useMemo(() => {
    if (!filteredItems.length) return null;
    return filteredItems.find((i) => i.id === selectedId) || filteredItems[0];
  }, [filteredItems, selectedId]);

  function handleCopy(value, fieldKey) {
    if (!value) return;
    navigator.clipboard?.writeText(String(value)).catch(() => {});
    playTap();
    setCopiedKey(fieldKey);
    clearTimeout(copyTimerRef.current);
    copyTimerRef.current = setTimeout(() => setCopiedKey(""), 1800);
  }

  function handleToggleRevealPassword() {
    const next = !revealPassword;
    setRevealPassword(next);
    clearTimeout(revealTimerRef.current);
    if (next) {
      revealTimerRef.current = setTimeout(() => setRevealPassword(false), 10000);
    }
  }

  async function unlockVault(e) {
    e.preventDefault();
    setError("");
    if (data?.settings?.offline) {
      setError(
        "Offline mode is enabled. Disable Offline mode in Settings to unlock Private Vault.",
      );
      return;
    }
    setUnlocking(true);
    try {
      if (!serverConnected) {
        await api.ensureOwnerSession().catch(() => {});
      }
      await api.unlockVault({ pin, password });
      setServerConnected?.(true);
      const res = await api.getVaultItems();
      const loaded = res.data || [];
      setItems(loaded);
      setSelectedId(loaded[0]?.id || "");
      setPin("");
      setPassword("");
      setStep("open");
      playSuccess();
    } catch (err) {
      setError(err.message || "Vault verification failed.");
    } finally {
      setUnlocking(false);
    }
  }

  async function handleLockVault() {
    await api.lockVault().catch(() => {});
    setStep("pin");
    setItems([]);
    setSelectedId("");
    setMode("view");
    setRevealPassword(false);
    setConfirmDeleteId("");
  }

  function openCreateForm() {
    playTap();
    setError("");
    setDraft({ ...EMPTY_DRAFT, backupEmails: [] });
    setMode("create");
    setMobileDetailOpen(true);
  }

  function openEditForm(item) {
    if (!item) return;
    playTap();
    setError("");
    setDraft({
      service: item.service || "",
      url: item.url || "",
      username: item.username || "",
      email: item.email || "",
      password: item.password || "",
      backupEmails: getBackupEmailsFromItem(item),
    });
    setMode("edit");
    setMobileDetailOpen(true);
  }

  function handleAddBackupInput() {
    playTap();
    setDraft((d) => ({
      ...d,
      backupEmails: [...(d.backupEmails || []), ""],
    }));
  }

  function handleBackupChange(idx, val) {
    setDraft((d) => ({
      ...d,
      backupEmails: (d.backupEmails || []).map((item, i) =>
        i === idx ? val : item,
      ),
    }));
  }

  function handleRemoveBackupInput(idx) {
    playTap();
    setDraft((d) => ({
      ...d,
      backupEmails: (d.backupEmails || []).filter((_, i) => i !== idx),
    }));
  }

  async function handleSaveDraft(e) {
    e.preventDefault();
    setError("");
    setSaving(true);
    const cleanedBackups = (draft.backupEmails || [])
      .map((s) => String(s || "").trim())
      .filter(Boolean);
    const payload = {
      service: draft.service.trim(),
      url: draft.url.trim(),
      username: draft.username.trim(),
      email: draft.email.trim(),
      password: draft.password,
      backupEmails: cleanedBackups,
      backupAccount: cleanedBackups[0] || "",
    };
    try {
      if (mode === "create") {
        const res = await api.createVaultItem(payload);
        const created = res.data;
        setItems((prev) => [created, ...prev]);
        setSelectedId(created.id);
        setMode("view");
        playSuccess();
      } else if (mode === "edit" && activeItem) {
        const res = await api.updateVaultItem(activeItem.id, payload);
        const updated = res.data;
        setItems((prev) => prev.map((x) => (x.id === updated.id ? updated : x)));
        setSelectedId(updated.id);
        setMode("view");
        playSuccess();
      }
    } catch (err) {
      setError(err.message || "Could not save encrypted entry.");
    } finally {
      setSaving(false);
    }
  }

  async function handleDeleteItem(id) {
    if (!id) return;
    setError("");
    try {
      await api.deleteVaultItem(id);
      playDelete();
      setItems((prev) => {
        const next = prev.filter((x) => x.id !== id);
        if (selectedId === id) setSelectedId(next[0]?.id || "");
        return next;
      });
      setConfirmDeleteId("");
      setMode("view");
      setMobileDetailOpen(false);
    } catch (err) {
      setError(err.message || "Could not delete entry.");
    }
  }

  const activeBackups = activeItem ? getBackupEmailsFromItem(activeItem) : [];

  return (
    <div
      className="pw-vault-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Private Vault"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose?.();
      }}
    >
      <div
        className={`pw-vault-sheet ${step === "open" ? "is-open" : "is-locked"} ${mobileDetailOpen ? "mobile-detail-open" : ""}`}
      >
        <header className="pw-vault-header">
          <div className="pw-vault-header-left">
            <span className="pw-vault-badge-icon" aria-hidden="true">
              <ShieldCheck size={16} />
            </span>
            <div>
              <h2>Private Vault</h2>
              <p>AES-256-GCM encrypted · Excluded from AI &amp; MCP</p>
            </div>
          </div>

          <div className="pw-vault-header-actions">
            {step === "open" && (
              <>
                <Button size="sm" kind="primary" icon={Plus} onClick={openCreateForm}>
                  Add account
                </Button>
                <Button size="sm" icon={Lock} onClick={handleLockVault}>
                  Lock
                </Button>
              </>
            )}
            <IconButton label="Close Private Vault" size="sm" onClick={onClose}>
              <X size={16} />
            </IconButton>
          </div>
        </header>

        {step === "pin" ? (
          <div className="pw-vault-lock-screen">
            <form className="pw-vault-unlock-card" onSubmit={unlockVault}>
              <div className="pw-vault-unlock-head">
                <KeyRound size={20} aria-hidden="true" />
                <div>
                  <h3>Two-step verification</h3>
                  <p>
                    Enter your 6-digit session PIN and server-configured{" "}
                    <code>VAULT_PASSPHRASE</code>.
                  </p>
                </div>
              </div>

              <Field
                label="6-digit PIN"
                type="password"
                inputMode="numeric"
                maxLength={6}
                autoFocus
                value={pin}
                onChange={(e) =>
                  setPin(e.target.value.replace(/\D/g, "").slice(0, 6))
                }
                placeholder="••••••"
              />
              <Field
                label="Vault passphrase"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter VAULT_PASSPHRASE"
              />

              {error && <p className="pw-error">{error}</p>}

              <Button
                kind="primary"
                type="submit"
                disabled={unlocking || pin.length !== 6 || !password}
              >
                {unlocking ? "Verifying…" : "Unlock Private Vault"}
              </Button>

              {data?.settings?.offline && (
                <p className="pw-muted">
                  Offline mode is enabled. Turn off Offline mode in Settings to
                  unlock Private Vault.
                </p>
              )}
            </form>
          </div>
        ) : (
          <div className="pw-vault-split">
            {/* Left Account Rail */}
            <aside className="pw-vault-rail" aria-label="Saved accounts">
              <div className="pw-vault-rail-top">
                <SearchField
                  value={query}
                  onChange={setQuery}
                  placeholder="Search app, username, backup…"
                />
              </div>

              <div className="pw-vault-list">
                {filteredItems.length === 0 ? (
                  <div className="pw-vault-list-empty">
                    <p className="pw-muted">
                      {items.length === 0
                        ? "No accounts saved yet."
                        : "No matching accounts."}
                    </p>
                    {items.length === 0 && (
                      <Button size="sm" icon={Plus} onClick={openCreateForm}>
                        Add first account
                      </Button>
                    )}
                  </div>
                ) : (
                  filteredItems.map((item) => {
                    const isSelected =
                      mode !== "create" && activeItem?.id === item.id;
                    const backups = getBackupEmailsFromItem(item);
                    return (
                      <button
                        key={item.id}
                        type="button"
                        className={`pw-vault-list-item ${isSelected ? "active" : ""}`}
                        onClick={() => {
                          playTap();
                          setSelectedId(item.id);
                          setMode("view");
                          setRevealPassword(false);
                          setConfirmDeleteId("");
                          setError("");
                          setMobileDetailOpen(true);
                        }}
                      >
                        <div className="pw-vault-list-row">
                          <strong>{item.service}</strong>
                        </div>
                        <span className="pw-vault-list-sub">
                          {item.username}
                          {item.email ? ` · ${item.email}` : ""}
                        </span>
                        {backups.length > 0 && (
                          <span className="pw-vault-list-backup">
                            Backup: {backups[0]}
                            {backups.length > 1 ? ` +${backups.length - 1}` : ""}
                          </span>
                        )}
                      </button>
                    );
                  })
                )}
              </div>
            </aside>

            {/* Right Detail Inspector / Editor */}
            <section className="pw-vault-detail" aria-label="Account details">
              {error && <p className="pw-error">{error}</p>}

              {mode === "create" || mode === "edit" ? (
                <form className="pw-vault-editor" onSubmit={handleSaveDraft}>
                  <div className="pw-vault-detail-head">
                    <div className="pw-vault-detail-title">
                      <IconButton
                        label="Back to accounts"
                        size="sm"
                        className="pw-vault-mobile-back"
                        type="button"
                        onClick={() => {
                          setMode("view");
                          setMobileDetailOpen(false);
                        }}
                      >
                        <ArrowLeft size={16} />
                      </IconButton>
                      <h3>
                        {mode === "create"
                          ? "Add account"
                          : `Edit ${activeItem?.service || "account"}`}
                      </h3>
                    </div>
                  </div>

                  <div className="pw-vault-form-grid">
                    <Field
                      label="App"
                      value={draft.service}
                      autoFocus
                      placeholder="e.g. Gmail, GitHub, Cloudflare…"
                      onChange={(e) =>
                        setDraft((d) => ({ ...d, service: e.target.value }))
                      }
                      required
                    />
                    <Field
                      label="Website"
                      value={draft.url}
                      placeholder="e.g. gmail.com"
                      onChange={(e) =>
                        setDraft((d) => ({ ...d, url: e.target.value }))
                      }
                    />
                    <Field
                      label="Username"
                      value={draft.username}
                      placeholder="Handle or login ID"
                      onChange={(e) =>
                        setDraft((d) => ({ ...d, username: e.target.value }))
                      }
                      required
                    />
                    <Field
                      label="Email"
                      type="email"
                      value={draft.email}
                      placeholder="you@example.com"
                      onChange={(e) =>
                        setDraft((d) => ({ ...d, email: e.target.value }))
                      }
                    />
                    <Field
                      label="Password"
                      type="text"
                      autoComplete="off"
                      spellCheck={false}
                      value={draft.password}
                      placeholder="Enter password"
                      onChange={(e) =>
                        setDraft((d) => ({ ...d, password: e.target.value }))
                      }
                      required
                    />
                  </div>

                  <div className="pw-vault-backup-section">
                    <div className="pw-vault-backup-head">
                      <span className="pw-vault-field-label">Backup Email</span>
                      <Button
                        type="button"
                        size="sm"
                        icon={Plus}
                        onClick={handleAddBackupInput}
                      >
                        Add backup email
                      </Button>
                    </div>
                    {(draft.backupEmails || []).length > 0 && (
                      <div className="pw-vault-backup-list">
                        {(draft.backupEmails || []).map((val, idx) => (
                          <div key={idx} className="pw-vault-backup-input-row">
                            <input
                              type="text"
                              className="pw-vault-input"
                              value={val}
                              placeholder={`Backup email ${idx + 1}`}
                              onChange={(e) =>
                                handleBackupChange(idx, e.target.value)
                              }
                            />
                            <IconButton
                              type="button"
                              label={`Remove backup email ${idx + 1}`}
                              size="sm"
                              onClick={() => handleRemoveBackupInput(idx)}
                            >
                              <X size={14} />
                            </IconButton>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="pw-vault-editor-actions">
                    <Button
                      type="button"
                      onClick={() => {
                        setMode("view");
                        setError("");
                      }}
                    >
                      Cancel
                    </Button>
                    <Button kind="primary" type="submit" disabled={saving}>
                      {saving ? "Encrypting…" : "Encrypt & save"}
                    </Button>
                  </div>
                </form>
              ) : !activeItem ? (
                <Empty
                  icon={KeyRound}
                  title="Store your accounts safely"
                  text="Save app credentials and backup emails with 1-click copy."
                >
                  <Button kind="primary" icon={Plus} onClick={openCreateForm}>
                    Add account
                  </Button>
                </Empty>
              ) : (
                <div className="pw-vault-view">
                  <div className="pw-vault-detail-head">
                    <div className="pw-vault-detail-title">
                      <IconButton
                        label="Back to accounts"
                        size="sm"
                        className="pw-vault-mobile-back"
                        onClick={() => setMobileDetailOpen(false)}
                      >
                        <ArrowLeft size={16} />
                      </IconButton>
                      <h3>{activeItem.service}</h3>
                    </div>

                    <div className="pw-row-gap">
                      <Button
                        size="sm"
                        icon={Pencil}
                        onClick={() => openEditForm(activeItem)}
                      >
                        Edit
                      </Button>
                      {confirmDeleteId === activeItem.id ? (
                        <Button
                          size="sm"
                          kind="danger"
                          icon={Trash2}
                          onClick={() => handleDeleteItem(activeItem.id)}
                        >
                          Confirm delete
                        </Button>
                      ) : (
                        <IconButton
                          label="Delete account"
                          size="sm"
                          onClick={() => setConfirmDeleteId(activeItem.id)}
                        >
                          <Trash2 size={15} />
                        </IconButton>
                      )}
                    </div>
                  </div>

                  {activeItem.url && (
                    <a
                      className="pw-vault-url"
                      href={
                        /^https?:\/\//i.test(activeItem.url)
                          ? activeItem.url
                          : `https://${activeItem.url}`
                      }
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      <span>{activeItem.url}</span>
                      <ExternalLink size={12} />
                    </a>
                  )}

                  <div className="pw-vault-fields">
                    <div className="pw-vault-field-row">
                      <div className="pw-vault-field-copy">
                        <span className="pw-vault-field-label">Username</span>
                        <strong>{activeItem.username}</strong>
                      </div>
                      <CopyButton
                        value={activeItem.username}
                        fieldKey="username"
                        copiedKey={copiedKey}
                        onCopy={handleCopy}
                        label="Copy username"
                      />
                    </div>

                    {activeItem.email && (
                      <div className="pw-vault-field-row">
                        <div className="pw-vault-field-copy">
                          <span className="pw-vault-field-label">Email</span>
                          <strong>{activeItem.email}</strong>
                        </div>
                        <CopyButton
                          value={activeItem.email}
                          fieldKey="email"
                          copiedKey={copiedKey}
                          onCopy={handleCopy}
                          label="Copy email"
                        />
                      </div>
                    )}

                    <div className="pw-vault-field-row">
                      <div className="pw-vault-field-copy">
                        <span className="pw-vault-field-label">Password</span>
                        <code className="pw-vault-secret">
                          {revealPassword
                            ? activeItem.password
                            : "••••••••••••"}
                        </code>
                      </div>
                      <div className="pw-row-gap">
                        <IconButton
                          label={revealPassword ? "Hide password" : "Reveal password"}
                          size="sm"
                          onClick={handleToggleRevealPassword}
                        >
                          {revealPassword ? (
                            <EyeOff size={14} />
                          ) : (
                            <Eye size={14} />
                          )}
                        </IconButton>
                        <CopyButton
                          value={activeItem.password}
                          fieldKey="password"
                          copiedKey={copiedKey}
                          onCopy={handleCopy}
                          label="Copy password"
                        />
                      </div>
                    </div>

                    {activeBackups.length > 0 &&
                      activeBackups.map((email, idx) => (
                        <div className="pw-vault-field-row" key={`${email}-${idx}`}>
                          <div className="pw-vault-field-copy">
                            <span className="pw-vault-field-label">
                              {activeBackups.length > 1
                                ? `Backup Email ${idx + 1}`
                                : "Backup Email"}
                            </span>
                            <strong>{email}</strong>
                          </div>
                          <CopyButton
                            value={email}
                            fieldKey={`backup-${idx}`}
                            copiedKey={copiedKey}
                            onCopy={handleCopy}
                            label={`Copy backup email ${idx + 1}`}
                          />
                        </div>
                      ))}
                  </div>
                </div>
              )}
            </section>
          </div>
        )}
      </div>
    </div>
  );
}
