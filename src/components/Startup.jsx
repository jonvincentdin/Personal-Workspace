import { useEffect, useRef, useState } from "react";
import { motion } from "motion/react";
import { Delete, LockKeyhole, Mail, Moon, Sun, ShieldCheck } from "lucide-react";
import { Button, IconButton, Field } from "./ui";
import { useStore } from "./Store";
import { api } from "../lib/apiClient";
import { playTap, playDelete, playSuccess } from "../lib/soundEffects";
import { SPRING_SHEET, SPRING_SNAPPY } from "../lib/motion";

export function Brand({ onClick }) {
  return (
    <button
      type="button"
      className="pw-brand"
      onClick={onClick}
      aria-label="Folio"
    >
      <span className="pw-brand-mark" aria-hidden="true">
        <span />
        <span />
        <span />
      </span>
      <span className="pw-brand-text">
        <strong>Folio</strong>
      </span>
    </button>
  );
}

export default function Startup({
  onEnter,
  pinRef,
  initial = "splash",
  resetToken = "",
  onClearResetToken,
}) {
  const {
    data,
    commit,
    notify,
    authReady,
    pinConfigured,
    setPinConfigured,
    setPinVerified,
  } = useStore();

  const [step, setStep] = useState(resetToken ? "pin-reset" : initial);
  const [code, setCode] = useState("");
  const pending = useRef("");
  const [error, setError] = useState("");
  const [shakeCount, setShakeCount] = useState(0);
  const [attempts, setAttempts] = useState(0);
  const [cooldown, setCooldown] = useState(0);
  const [submitting, setSubmitting] = useState(false);

  // Email verification -> PIN reset link states
  const [recoveryEmail, setRecoveryEmail] = useState("");
  const [sendingEmail, setSendingEmail] = useState(false);
  const [emailSent, setEmailSent] = useState(false);
  const [tokenState, setTokenState] = useState(() =>
    resetToken ? "verifying" : "idle",
  );

  // Instant macOS launch: resolve straight into PIN unlock / setup once authReady
  const effectiveStep =
    step === "splash"
      ? !authReady
        ? "splash"
        : resetToken
          ? "pin-reset"
          : pinConfigured
            ? "pin-unlock"
            : "pin-setup"
      : step === "pin-setup" && authReady && pinConfigured
        ? "pin-unlock"
        : step;

  const isPin = [
    "pin-setup",
    "pin-confirm",
    "pin-unlock",
    "pin-reset",
    "pin-reset-confirm",
  ].includes(effectiveStep);

  // Verify the PIN reset token from the Gmail link when opening the PIN Reset UI
  useEffect(() => {
    if (!resetToken) return;
    let active = true;
    api
      .verifyPinResetToken(resetToken)
      .then(() => {
        if (!active) return;
        setTokenState("valid");
        setStep("pin-reset");
      })
      .catch((err) => {
        if (!active) return;
        setTokenState("invalid");
        setError(
          err.message ||
            "This PIN reset link has expired or has already been used.",
        );
      });
    return () => {
      active = false;
    };
  }, [resetToken]);

  useEffect(() => {
    if (!cooldown) return;
    const id = setTimeout(() => setCooldown((v) => v - 1), 1000);
    return () => clearTimeout(id);
  }, [cooldown]);

  function changeStep(next) {
    setCode("");
    setError("");
    setStep(next);
  }

  function triggerPinError(message) {
    setCode("");
    setError(message);
    setShakeCount((n) => n + 1);
  }

  const enterDigit = async (key) => {
    if (cooldown || submitting) return;
    if (
      (effectiveStep === "pin-reset" || effectiveStep === "pin-reset-confirm") &&
      tokenState !== "valid"
    ) {
      return;
    }
    if (key === "Backspace") {
      playDelete();
      setCode((v) => v.slice(0, -1));
      return;
    }
    if (!/^\d$/.test(key)) return;
    const next = code + key;
    if (next.length > 6) return;
    playTap();
    setCode(next);
    setError("");

    if (next.length === 6) {
      if (effectiveStep === "pin-setup") {
        pending.current = next;
        changeStep("pin-confirm");
      } else if (effectiveStep === "pin-confirm") {
        if (next === pending.current) {
          setSubmitting(true);
          try {
            await api.setupPin(next);
          } catch (err) {
            if (err.code === "PIN_ALREADY_CONFIGURED") {
              setSubmitting(false);
              setPinConfigured(true);
              changeStep("pin-unlock");
              triggerPinError(
                "Your permanent PIN is already set. Enter your existing PIN or use Forgot PIN.",
              );
              return;
            }
            // Offline fallback: save locally so Store syncs it to Neon when server connects
          } finally {
            setSubmitting(false);
          }
          localStorage.setItem("pw-pin-hash", "configured");
          localStorage.setItem("pw-pin-code", next);
          pinRef.current = next;
          pending.current = "";
          setPinConfigured(true);
          setPinVerified(true);
          onEnter();
        } else {
          triggerPinError("Those PINs don’t match. Try confirming again.");
        }
      } else if (effectiveStep === "pin-reset") {
        pending.current = next;
        changeStep("pin-reset-confirm");
      } else if (effectiveStep === "pin-reset-confirm") {
        if (next === pending.current) {
          setSubmitting(true);
          try {
            await api.resetPinWithToken({ token: resetToken, pin: next });
            localStorage.setItem("pw-pin-hash", "configured");
            localStorage.setItem("pw-pin-code", next);
            pinRef.current = next;
            pending.current = "";
            setPinConfigured(true);
            setPinVerified(true);
            if (onClearResetToken) onClearResetToken();
            notify("Workspace PIN has been reset");
            onEnter();
          } catch (err) {
            triggerPinError(
              err.message ||
                "Could not reset PIN with this link. Request a new reset email.",
            );
          } finally {
            setSubmitting(false);
          }
        } else {
          triggerPinError("Those PINs don’t match. Try confirming again.");
        }
      } else {
        setSubmitting(true);
        try {
          await api.verifyPin(next);
          localStorage.setItem("pw-pin-hash", "configured");
          localStorage.setItem("pw-pin-code", next);
          pinRef.current = next;
          setPinVerified(true);
          setCode("");
          setSubmitting(false);
          playSuccess();
          onEnter();
          return;
        } catch (err) {
          setSubmitting(false);
          if (err.status === 429 || err.code === "PIN_COOLDOWN") {
            setCode("");
            setCooldown(err.details?.cooldownSeconds || 15);
            setAttempts(0);
            setShakeCount((n) => n + 1);
            return;
          }
          if (err.status === 401 && err.code === "INVALID_PIN") {
            triggerPinError(err.message);
            return;
          }
        }

        // Offline fallback check against permanent stored PIN across browser sessions
        const savedLocalPin =
          pinRef.current || localStorage.getItem("pw-pin-code");
        if (savedLocalPin && next === savedLocalPin) {
          pinRef.current = next;
          setPinVerified(true);
          setCode("");
          onEnter();
        } else {
          triggerPinError("That PIN doesn’t match. Please try again.");
          setAttempts((n) => n + 1);
          if (attempts >= 2) {
            setCooldown(15);
            setAttempts(0);
          }
        }
      }
    }
  };

  const handler = useRef(enterDigit);
  useEffect(() => {
    handler.current = enterDigit;
  });

  useEffect(() => {
    if (!isPin) return;
    const keydown = (e) => {
      if (/^\d$/.test(e.key) || e.key === "Backspace") {
        e.preventDefault();
        handler.current(e.key);
      }
    };
    window.addEventListener("keydown", keydown);
    return () => window.removeEventListener("keydown", keydown);
  }, [isPin]);

  const handleSendResetEmail = async (e) => {
    e.preventDefault();
    setError("");
    setEmailSent(false);
    setSendingEmail(true);
    try {
      await api.requestPinResetEmail({ email: recoveryEmail.trim() });
      setEmailSent(true);
      setRecoveryEmail("");
    } catch (err) {
      setError(err.message || "Could not send PIN reset link.");
    } finally {
      setSendingEmail(false);
    }
  };

  const toggleTheme = () =>
    commit(
      "Appearance changed",
      (d) => ({
        ...d,
        profile: {
          ...d.profile,
          theme: d.profile.theme === "dark" ? "light" : "dark",
        },
      }),
      null,
      { undo: false },
    );

  const isResetStep =
    effectiveStep === "pin-reset" || effectiveStep === "pin-reset-confirm";
  const firstName = (data.profile?.name || "User").split(" ")[0];

  return (
    <div className="pw-startup">
      <header>
        <Brand />
        <IconButton label="Toggle appearance" onClick={toggleTheme}>
          {data.profile?.theme === "dark" ? (
            <Sun size={18} />
          ) : (
            <Moon size={18} />
          )}
        </IconButton>
      </header>

      {effectiveStep === "splash" ? (
        <main className="pw-splash-content">
          <motion.div
            className="pw-launch-card"
            initial={{ opacity: 0, scale: 0.96 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={SPRING_SHEET}
          >
            <span className="pw-launch-mark" aria-hidden="true">
              <span />
              <span />
              <span />
            </span>
            <p className="pw-muted">Opening Folio…</p>
          </motion.div>
        </main>
      ) : (
        <main className="pw-auth-wrap">
          <motion.section
            className="pw-auth-card"
            initial={{ opacity: 0, y: 10, scale: 0.985 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            transition={SPRING_SHEET}
          >
            {isResetStep && tokenState === "verifying" ? (
              <>
                <span className="pw-auth-symbol-wrap" aria-hidden="true">
                  <ShieldCheck size={22} />
                </span>
                <h1>Verifying reset link…</h1>
                <p>Checking your one-time PIN reset token.</p>
              </>
            ) : isResetStep && tokenState === "invalid" ? (
              <>
                <span className="pw-auth-symbol-wrap" aria-hidden="true">
                  <ShieldCheck size={22} />
                </span>
                <h1>Reset link expired</h1>
                <p className="pw-error" role="alert">
                  {error ||
                    "This PIN reset link has expired or has already been used."}
                </p>
                <Button
                  kind="primary"
                  onClick={() => {
                    if (onClearResetToken) onClearResetToken();
                    changeStep("recovery");
                  }}
                >
                  Request a new PIN reset link
                </Button>
                <Button
                  kind="text"
                  onClick={() => {
                    if (onClearResetToken) onClearResetToken();
                    changeStep(pinConfigured ? "pin-unlock" : "pin-setup");
                  }}
                >
                  Back to PIN screen
                </Button>
              </>
            ) : isPin ? (
              <>
                <span className="pw-auth-symbol-wrap" aria-hidden="true">
                  <LockKeyhole size={20} />
                </span>
                <h1>
                  {effectiveStep === "pin-setup"
                    ? "Set your workspace PIN"
                    : effectiveStep === "pin-confirm"
                      ? "Confirm your PIN"
                      : effectiveStep === "pin-reset"
                        ? "Reset your workspace PIN"
                        : effectiveStep === "pin-reset-confirm"
                          ? "Confirm your new PIN"
                          : `Welcome back, ${firstName}`}
                </h1>
                <p>
                  {effectiveStep === "pin-setup"
                    ? "Choose a six-digit PIN. You only need to set this once."
                    : effectiveStep === "pin-confirm"
                      ? "Enter the same six digits to save your PIN."
                      : effectiveStep === "pin-reset"
                        ? "Enter a new six-digit PIN for your workspace."
                        : effectiveStep === "pin-reset-confirm"
                          ? "Enter the same six digits to save your new PIN."
                          : "Enter your six-digit PIN to unlock."}
                </p>

                <motion.div
                  key={shakeCount}
                  className="pw-pin-dots"
                  role="status"
                  aria-label={`${code.length} of 6 digits entered`}
                  animate={
                    shakeCount > 0 ? { x: [0, -9, 9, -6, 6, -3, 3, 0] } : undefined
                  }
                  transition={{ duration: 0.36 }}
                >
                  {Array.from({ length: 6 }, (_, i) => {
                    const filled = i < code.length;
                    return (
                      <motion.span
                        key={i}
                        className={`pw-pin-dot ${filled ? "filled" : ""}`}
                        animate={{ scale: filled ? 1.12 : 1 }}
                        transition={SPRING_SNAPPY}
                      />
                    );
                  })}
                </motion.div>

                <p className="pw-error" role="alert">
                  {cooldown
                    ? `Too many attempts. Try again in ${cooldown}s.`
                    : error}
                </p>

                <div className="pw-keypad">
                  {[
                    "1",
                    "2",
                    "3",
                    "4",
                    "5",
                    "6",
                    "7",
                    "8",
                    "9",
                    "clear",
                    "0",
                    "Backspace",
                  ].map((key) => {
                    const isUtil = key === "clear" || key === "Backspace";
                    return (
                      <button
                        key={key}
                        type="button"
                        className={isUtil ? "keypad-utility" : ""}
                        disabled={!!cooldown || submitting}
                        aria-label={
                          key === "clear"
                            ? "Clear PIN"
                            : key === "Backspace"
                              ? "Delete last digit"
                              : key
                        }
                        onClick={() =>
                          key === "clear" ? setCode("") : enterDigit(key)
                        }
                      >
                        {key === "Backspace" ? (
                          <Delete size={19} />
                        ) : key === "clear" ? (
                          "Clear"
                        ) : (
                          key
                        )}
                      </button>
                    );
                  })}
                </div>

                {(effectiveStep === "pin-confirm" ||
                  effectiveStep === "pin-reset-confirm") && (
                  <Button
                    kind="text"
                    onClick={() => {
                      pending.current = "";
                      changeStep(
                        effectiveStep === "pin-reset-confirm"
                          ? "pin-reset"
                          : "pin-setup",
                      );
                    }}
                  >
                    Start over
                  </Button>
                )}

                {effectiveStep === "pin-unlock" && (
                  <Button
                    kind="text"
                    onClick={() => {
                      setEmailSent(false);
                      setRecoveryEmail("");
                      changeStep("recovery");
                    }}
                  >
                    Forgot PIN?
                  </Button>
                )}
              </>
            ) : (
              <>
                <span className="pw-auth-symbol-wrap" aria-hidden="true">
                  <Mail size={20} />
                </span>
                <h1>Reset workspace PIN</h1>
                <p>
                  Enter your registered Gmail address to receive a one-time PIN
                  reset link.
                </p>
                {emailSent && (
                  <div className="pw-notice">
                    PIN reset link sent. Check your Gmail inbox and open the
                    link to set a new PIN.
                  </div>
                )}
                <form className="pw-form" onSubmit={handleSendResetEmail}>
                  <Field
                    label="Gmail address"
                    type="email"
                    value={recoveryEmail}
                    onChange={(e) => setRecoveryEmail(e.target.value)}
                    required
                    placeholder="Enter your Gmail address"
                  />
                  {error && (
                    <p className="pw-error" role="alert">
                      {error}
                    </p>
                  )}
                  <Button
                    kind="primary"
                    type="submit"
                    disabled={sendingEmail}
                  >
                    {sendingEmail ? "Sending reset link…" : "Send reset link"}
                  </Button>
                </form>
                <Button kind="text" onClick={() => changeStep("pin-unlock")}>
                  Back to PIN unlock
                </Button>
              </>
            )}
            <small className="pw-auth-disclaimer">
              Backed by Neon Postgres & server-validated sessions.
            </small>
          </motion.section>
        </main>
      )}

      <footer>
        <span>Folio</span>
      </footer>
    </div>
  );
}
