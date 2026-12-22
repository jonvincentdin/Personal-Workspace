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

const CATEGORIES = ["All", "Email", "Dev", "Finance", "Social", "Personal", "Other"];
const EDIT_CATEGORIES = ["Email", "Dev", "Finance", "Social", "Personal", "Other"];
const LOGIN_METHODS = ["Password", "Google", "GitHub", "Apple", "SSO"];
const TWO_FACTOR_METHODS = [
  "None",
  "Authenticator App",
  "Passkey",
  "SMS",
  "Email",
  "Hardware Key",
];
const SSO_METHODS = new Set(["Google", "GitHub", "Apple", "SSO"]);

const EMPTY_DRAFT = {
  service: "",
  url: "",
  category: "Other",
  loginMethod: "Password",
  username: "",
  password: "",
  backupAccount: "",
  twoFactorMethod: "None",
  recoveryCodes: "",
  notes: "",
};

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
  const { data, serverConnected } = useStore();
  const [step, setStep] = useState("pin"); // "pin" | "open"
  const [pin, setPin] = useState("");
  const [password, setPassword] = useState("");
  const [unlocking, setUnlocking] = useState(false);
  const [error, setError] = useState("");

  const [items, setItems] = useState([]);
  const [query, setQuery] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("All");
  const [selectedId, setSelectedId] = useState("");
  const [mobileDetailOpen, setMobileDetailOpen] = useState(false);

  const [mode, setMode] = useState("view"); // "view" | "create" | "edit"
  const [draft, setDraft] = useState(EMPTY_DRAFT);
  const [saving, setSaving] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState("");

  const [revealPassword, setRevealPassword] = useState(false);
  const [revealCodes, setRevealCodes] = useState(false);
  const [copiedKey, setCopiedKey] = useState("");
  const copyTimerRef = useRef(null);
  const revealTimerRef = useRef(null);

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
      if (categoryFilter !== "All" && (item.category || "Other") !== categoryFilter) {
        return false;
      }
      if (!q) return true;
      return [
        item.service,
        item.username,
        item.backupAccount,
        item.url,
        item.category,
        item.loginMethod,
      ]
        .join(" ")
        .toLowerCase()
        .includes(q);
    });
  }, [items, query, categoryFilter]);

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
    if (!serverConnected || data?.settings?.offline) {
      setError(
        "Private Vault requires an active server connection with AES-256-GCM encryption.",
      );
      return;
    }
    setUnlocking(true);
    try {
      await api.unlockVault({ pin, password });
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
    setRevealCodes(false);
    setConfirmDeleteId("");
  }

  function openCreateForm() {
    playTap();
    setError("");
    setDraft({
      ...EMPTY_DRAFT,
      category: categoryFilter !== "All" ? categoryFilter : "Other",
    });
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
      category: item.category || "Other",
      loginMethod: item.loginMethod || "Password",
      username: item.username || "",
      password: item.password || "",
      backupAccount: item.backupAccount || "",
      twoFactorMethod: item.twoFactorMethod || "None",
      recoveryCodes: item.recoveryCodes || "",
      notes: item.notes || "",
    });
    setMode("edit");
    setMobileDetailOpen(true);
  }

  async function handleSaveDraft(e) {
    e.preventDefault();
    setError("");
    setSaving(true);
    try {
      if (mode === "create") {
        const res = await api.createVaultItem(draft);
        const created = res.data;
        setItems((prev) => [created, ...prev]);
        setSelectedId(created.id);
        setMode("view");
        playSuccess();
      } else if (mode === "edit" && activeItem) {
        const res = await api.updateVaultItem(activeItem.id, draft);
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

  const isSsoDraft = SSO_METHODS.has(draft.loginMethod);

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

              {(!serverConnected || data?.settings?.offline) && (
                <p className="pw-muted">
                  Connect to your Folio server and configure a 6-digit PIN in
                  Security settings to unlock Private Vault.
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
                  placeholder="Search service, email, backup…"
                />
                <div className="pw-vault-cat-pills" role="tablist">
                  {CATEGORIES.map((cat) => (
                    <button
                      key={cat}
                      type="button"
                      className={categoryFilter === cat ? "active" : ""}
                      onClick={() => setCategoryFilter(cat)}
                    >
                      {cat}
                    </button>
                  ))}
                </div>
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
                          setRevealCodes(false);
                          setConfirmDeleteId("");
                          setError("");
                          setMobileDetailOpen(true);
                        }}
                      >
                        <div className="pw-vault-list-row">
                          <strong>{item.service}</strong>
                          <span className="pw-vault-mini-pill">
                            {item.loginMethod || "Password"}
                          </span>
                        </div>
                        <span className="pw-vault-list-sub">{item.username}</span>
                        {item.backupAccount && (
                          <span className="pw-vault-list-backup">
                            Backup: {item.backupAccount}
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
                          ? "Add encrypted account"
                          : `Edit ${activeItem?.service || "account"}`}
                      </h3>
                    </div>
                  </div>

                  <div className="pw-vault-form-grid">
                    <Field
                      label="Service / App name"
                      value={draft.service}
                      autoFocus
                      placeholder="e.g. GitHub, Cloudflare, Gmail…"
                      onChange={(e) =>
                        setDraft((d) => ({ ...d, service: e.target.value }))
                      }
                      required
                    />
                    <Field
                      label="Website URL (optional)"
                      value={draft.url}
                      placeholder="https://…"
                      onChange={(e) =>
                        setDraft((d) => ({ ...d, url: e.target.value }))
                      }
                    />
                    <Field label="Category">
                      <select
                        value={draft.category}
                        onChange={(e) =>
                          setDraft((d) => ({ ...d, category: e.target.value }))
                        }
                      >
                        {EDIT_CATEGORIES.map((c) => (
                          <option key={c} value={c}>
                            {c}
                          </option>
                        ))}
                      </select>
                    </Field>
                    <Field label="Login method">
                      <select
                        value={draft.loginMethod}
                        onChange={(e) =>
                          setDraft((d) => ({
                            ...d,
                            loginMethod: e.target.value,
                          }))
                        }
                      >
                        {LOGIN_METHODS.map((m) => (
                          <option key={m} value={m}>
                            {m}
                          </option>
                        ))}
                      </select>
                    </Field>
                    <Field
                      label="Email / Username"
                      value={draft.username}
                      placeholder="you@example.com or handle"
                      onChange={(e) =>
                        setDraft((d) => ({ ...d, username: e.target.value }))
                      }
                      required
                    />
                    <Field
                      label={
                        isSsoDraft
                          ? "Password / Secret (optional for SSO)"
                          : "Password / Secret"
                      }
                      type="password"
                      value={draft.password}
                      placeholder={
                        isSsoDraft ? "Leave blank if signed in via SSO" : "••••••••••••"
                      }
                      onChange={(e) =>
                        setDraft((d) => ({ ...d, password: e.target.value }))
                      }
                      required={!isSsoDraft}
                    />
                    <Field
                      label="Backup / Recovery account"
                      value={draft.backupAccount}
                      placeholder="Backup email, phone, or parent account"
                      onChange={(e) =>
                        setDraft((d) => ({
                          ...d,
                          backupAccount: e.target.value,
                        }))
                      }
                    />
                    <Field label="2FA / Security method">
                      <select
                        value={draft.twoFactorMethod}
                        onChange={(e) =>
                          setDraft((d) => ({
                            ...d,
                            twoFactorMethod: e.target.value,
                          }))
                        }
                      >
                        {TWO_FACTOR_METHODS.map((m) => (
                          <option key={m} value={m}>
                            {m}
                          </option>
                        ))}
                      </select>
                    </Field>
                  </div>

                  <Field label="Backup recovery codes (encrypted)">
                    <textarea
                      rows={3}
                      className="pw-vault-textarea mono"
                      value={draft.recoveryCodes}
                      placeholder="Paste one-time backup codes (one per line)…"
                      onChange={(e) =>
                        setDraft((d) => ({
                          ...d,
                          recoveryCodes: e.target.value,
                        }))
                      }
                    />
                  </Field>

                  <Field label="Security notes / PINs (encrypted)">
                    <textarea
                      rows={3}
                      className="pw-vault-textarea"
                      value={draft.notes}
                      placeholder="Security questions, account PIN, billing notes, recovery details…"
                      onChange={(e) =>
                        setDraft((d) => ({ ...d, notes: e.target.value }))
                      }
                    />
                  </Field>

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
                  text="Save credentials, backup accounts, 2FA recovery codes, and security notes with 1-click copy."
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
                      <div>
                        <h3>{activeItem.service}</h3>
                        <div className="pw-vault-pills">
                          <span className="pw-vault-mini-pill">
                            {activeItem.category || "Other"}
                          </span>
                          <span className="pw-vault-mini-pill brand">
                            Login: {activeItem.loginMethod || "Password"}
                          </span>
                          {activeItem.twoFactorMethod &&
                            activeItem.twoFactorMethod !== "None" && (
                              <span className="pw-vault-mini-pill">
                                2FA: {activeItem.twoFactorMethod}
                              </span>
                            )}
                        </div>
                      </div>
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
                        <span className="pw-vault-field-label">
                          Email / Username
                        </span>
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

                    {activeItem.password ? (
                      <div className="pw-vault-field-row">
                        <div className="pw-vault-field-copy">
                          <span className="pw-vault-field-label">
                            Password / Secret
                          </span>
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
                    ) : (
                      <div className="pw-vault-field-row">
                        <div className="pw-vault-field-copy">
                          <span className="pw-vault-field-label">Password</span>
                          <span className="pw-muted">
                            Signed in with {activeItem.loginMethod || "SSO"}
                          </span>
                        </div>
                      </div>
                    )}

                    <div className="pw-vault-field-row">
                      <div className="pw-vault-field-copy">
                        <span className="pw-vault-field-label">
                          Backup / Recovery account
                        </span>
                        {activeItem.backupAccount ? (
                          <strong>{activeItem.backupAccount}</strong>
                        ) : (
                          <span className="pw-muted">Not set</span>
                        )}
                      </div>
                      {activeItem.backupAccount && (
                        <CopyButton
                          value={activeItem.backupAccount}
                          fieldKey="backupAccount"
                          copiedKey={copiedKey}
                          onCopy={handleCopy}
                          label="Copy backup account"
                        />
                      )}
                    </div>

                    {activeItem.recoveryCodes && (
                      <div className="pw-vault-field-block">
                        <div className="pw-vault-field-block-head">
                          <span className="pw-vault-field-label">
                            Backup recovery codes
                          </span>
                          <div className="pw-row-gap">
                            <IconButton
                              label={revealCodes ? "Hide codes" : "Reveal codes"}
                              size="sm"
                              onClick={() => setRevealCodes((v) => !v)}
                            >
                              {revealCodes ? (
                                <EyeOff size={14} />
                              ) : (
                                <Eye size={14} />
                              )}
                            </IconButton>
                            <CopyButton
                              value={activeItem.recoveryCodes}
                              fieldKey="recoveryCodes"
                              copiedKey={copiedKey}
                              onCopy={handleCopy}
                              label="Copy recovery codes"
                            />
                          </div>
                        </div>
                        <pre className="pw-vault-codes">
                          {revealCodes
                            ? activeItem.recoveryCodes
                            : "••••-••••  ••••-••••\n••••-••••  ••••-••••"}
                        </pre>
                      </div>
                    )}

                    {activeItem.notes && (
                      <div className="pw-vault-field-block">
                        <div className="pw-vault-field-block-head">
                          <span className="pw-vault-field-label">
                            Security notes / PINs
                          </span>
                          <CopyButton
                            value={activeItem.notes}
                            fieldKey="notes"
                            copiedKey={copiedKey}
                            onCopy={handleCopy}
                            label="Copy notes"
                          />
                        </div>
                        <p className="pw-vault-notes">{activeItem.notes}</p>
                      </div>
                    )}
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
