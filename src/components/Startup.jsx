import { useEffect, useRef, useState } from "react";
import { Delete, Mail, Moon, Sun, ShieldCheck } from "lucide-react";
import { Button, IconButton, Field, Mascot } from "./ui";
import { useStore } from "./Store";
import { api } from "../lib/apiClient";
import { playTap, playDelete, playSuccess } from "../lib/soundEffects";

export function Brand({ onClick }) {
  return (
    <button
      className="pw-brand"
      onClick={onClick}
      aria-label="Personal Workspace"
    >
      <span className="pw-brand-mark">
        <span />
        <span />
        <span />
      </span>
      <span>
        Personal
        <br />
        <strong>Workspace</strong>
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
  const [splashDone, setSplashDone] = useState(
    Boolean(resetToken) || initial !== "splash",
  );
  const [code, setCode] = useState("");
  const pending = useRef("");
  const [error, setError] = useState("");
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

  const isPin = [
    "pin-setup",
    "pin-confirm",
    "pin-unlock",
    "pin-reset",
    "pin-reset-confirm",
  ].includes(step);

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

  // Full 3-second splash intro (no skip intro)
  useEffect(() => {
    if (step !== "splash") return;
    const id = setTimeout(() => {
      setSplashDone(true);
    }, 3000);
    return () => clearTimeout(id);
  }, [step]);

  // Once both the 3-second splash and server PIN status check finish, open PIN setup (first time only) or PIN unlock
  useEffect(() => {
    if (step === "splash" && splashDone && authReady) {
      const id = setTimeout(() => {
        if (resetToken) {
          setStep("pin-reset");
        } else {
          setStep(pinConfigured ? "pin-unlock" : "pin-setup");
        }
      }, 0);
      return () => clearTimeout(id);
    }
    if (step === "pin-setup" && authReady && pinConfigured) {
      const id = setTimeout(() => {
        setStep("pin-unlock");
      }, 0);
      return () => clearTimeout(id);
    }
  }, [step, splashDone, authReady, pinConfigured, resetToken]);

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

  const enterDigit = async (key) => {
    if (cooldown || submitting) return;
    if (
      (step === "pin-reset" || step === "pin-reset-confirm") &&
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
      if (step === "pin-setup") {
        pending.current = next;
        changeStep("pin-confirm");
      } else if (step === "pin-confirm") {
        if (next === pending.current) {
          setSubmitting(true);
          try {
            await api.setupPin(next);
          } catch (err) {
            if (err.code === "PIN_ALREADY_CONFIGURED") {
              setSubmitting(false);
              setPinConfigured(true);
              changeStep("pin-unlock");
              setError(
                "Your permanent PIN is already set. Enter your existing PIN or use Forgot PIN to reset it.",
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
          setCode("");
          setError("Those PINs don’t match. Try the confirmation again.");
        }
      } else if (step === "pin-reset") {
        pending.current = next;
        changeStep("pin-reset-confirm");
      } else if (step === "pin-reset-confirm") {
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
            setCode("");
            setError(
              err.message ||
                "Could not reset PIN with this link. Request a new reset email.",
            );
          } finally {
            setSubmitting(false);
          }
        } else {
          setCode("");
          setError("Those PINs don’t match. Try the confirmation again.");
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
            return;
          }
          if (err.status === 401 && err.code === "INVALID_PIN") {
            setCode("");
            setError(err.message);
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
          setCode("");
          setError("That PIN doesn’t match. Please try again.");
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

  const theme = () =>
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

  const isResetStep = step === "pin-reset" || step === "pin-reset-confirm";

  return (
    <div className={`pw-startup ${step === "splash" ? "splash" : ""}`}>
      <header>
        <Brand />
        <IconButton label="Toggle appearance" onClick={theme}>
          {data.profile.theme === "dark" ? (
            <Sun size={20} />
          ) : (
            <Moon size={20} />
          )}
        </IconButton>
      </header>
      {step === "splash" ? (
        <main className="pw-splash-content">
          <picture className="pw-splash-figure">
            <source
              media="(prefers-reduced-motion: reduce)"
              srcSet={
                new URL(
                  "../assets/animations/splash-screen/max-badi_splash_poster_desktop_01.png",
                  import.meta.url,
                ).href
              }
            />
            <source
              media="(max-width: 600px)"
              srcSet={
                new URL(
                  "../assets/animations/splash-screen/max-badi_splash_intro_mobile_01.webp",
                  import.meta.url,
                ).href
              }
            />
            <img
              src={
                new URL(
                  "../assets/animations/splash-screen/max-badi_splash_intro_desktop_01.webp",
                  import.meta.url,
                ).href
              }
              alt="Max and Badi"
            />
          </picture>
          <h1>A little more space for what matters.</h1>
          <p className="pw-muted">Plan your day. Make room for your dreams.</p>
          <div className="pw-intro-progress" />
        </main>
      ) : (
        <main className="pw-auth-wrap">
          <section className={`pw-auth-card ${isPin ? "pw-pin-bare" : ""}`}>
            {isResetStep && tokenState === "verifying" ? (
              <>
                <ShieldCheck className="pw-auth-symbol" />
                <h1>Verifying PIN reset link…</h1>
                <p>Checking your one-time PIN reset token.</p>
              </>
            ) : isResetStep && tokenState === "invalid" ? (
              <>
                <ShieldCheck className="pw-auth-symbol" />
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
                <div className="pw-pin-avatar">
                  <Mascot
                    path="duo/duo_welcome_01.png"
                    alt="Max and Badi"
                  />
                </div>
                <h1>
                  {step === "pin-setup"
                    ? "Set your workspace PIN"
                    : step === "pin-confirm"
                      ? "Confirm your PIN"
                      : step === "pin-reset"
                        ? "Reset your workspace PIN"
                        : step === "pin-reset-confirm"
                          ? "Confirm your new PIN"
                          : `Welcome back, ${(data.profile.name || "Jon").split(" ")[0]}`}
                </h1>
                <p>
                  {step === "pin-setup"
                    ? "Choose a six-digit PIN. You will only need to set this once."
                    : step === "pin-confirm"
                      ? "Enter the same six digits to save your PIN."
                      : step === "pin-reset"
                        ? "Enter a new six-digit PIN for your workspace."
                        : step === "pin-reset-confirm"
                          ? "Enter the same six digits to save your new PIN."
                          : "Enter your six-digit PIN to unlock your workspace."}
                </p>
                <div
                  className="pw-pin-dots"
                  role="status"
                  aria-label={`${code.length} of 6 digits entered`}
                >
                  {Array.from({ length: 6 }, (_, i) => (
                    <span key={i} className={i < code.length ? "filled" : ""} />
                  ))}
                </div>
                <p className="pw-error" role="alert">
                  {cooldown
                    ? `Take a moment. Try again in ${cooldown}s.`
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
                  ].map((key) => (
                    <button
                      key={key}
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
                        <Delete size={20} />
                      ) : key === "clear" ? (
                        "Clear"
                      ) : (
                        key
                      )}
                    </button>
                  ))}
                </div>
                {(step === "pin-confirm" || step === "pin-reset-confirm") && (
                  <Button
                    kind="text"
                    onClick={() => {
                      pending.current = "";
                      changeStep(
                        step === "pin-reset-confirm"
                          ? "pin-reset"
                          : "pin-setup",
                      );
                    }}
                  >
                    Start over
                  </Button>
                )}
                {step === "pin-unlock" && (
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
                <Mail className="pw-auth-symbol" />
                <h1>Reset workspace PIN</h1>
                <p>
                  Enter your registered Gmail address to verify your identity
                  and receive a PIN reset link.
                </p>
                {emailSent && (
                  <div className="pw-notice">
                    PIN reset link sent! Check your Gmail inbox and open the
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
          </section>
        </main>
      )}
      <footer>
        <span>Personal Workspace</span>
      </footer>
    </div>
  );
}
