import { useEffect, useRef, useState } from "react";
import { Delete, Moon, Sun, ShieldCheck } from "lucide-react";
import { Button, IconButton, Field, Mascot } from "./ui";
import { useStore } from "./Store";
import { api } from "../lib/apiClient";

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

export default function Startup({ onEnter, pinRef, initial = "splash" }) {
  const {
    data,
    commit,
    authReady,
    pinConfigured,
    setPinConfigured,
    setPinVerified,
  } = useStore();
  const [step, setStep] = useState(initial);
  const [splashDone, setSplashDone] = useState(initial !== "splash");
  const [code, setCode] = useState("");
  const pending = useRef("");
  const [error, setError] = useState("");
  const [attempts, setAttempts] = useState(0);
  const [cooldown, setCooldown] = useState(0);
  const [recoveryPassword, setRecoveryPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const isPin = ["pin-setup", "pin-confirm", "pin-unlock"].includes(step);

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
        setStep(pinConfigured ? "pin-unlock" : "pin-setup");
      }, 0);
      return () => clearTimeout(id);
    }
  }, [step, splashDone, authReady, pinConfigured]);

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
    if (key === "Backspace") {
      setCode((v) => v.slice(0, -1));
      return;
    }
    if (!/^\d$/.test(key)) return;
    const next = code + key;
    if (next.length > 6) return;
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
          } catch {
            // Offline fallback
          } finally {
            setSubmitting(false);
          }
          localStorage.setItem("pw-pin-hash", "configured");
          pinRef.current = next;
          pending.current = "";
          setPinConfigured(true);
          setPinVerified(true);
          onEnter();
        } else {
          setCode("");
          setError("Those PINs don’t match. Try the confirmation again.");
        }
      } else {
        setSubmitting(true);
        try {
          await api.verifyPin(next);
          pinRef.current = next;
          setPinVerified(true);
          setCode("");
          setSubmitting(false);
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

        // Offline fallback check
        if (pinRef.current && next === pinRef.current) {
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
          <section className="pw-auth-card">
            {isPin ? (
              <>
                <div className="pw-pin-avatar">
                  <Mascot
                    path="max/poses/max_pose_attentive_01.png"
                    alt="Max"
                  />
                </div>
                <h1>
                  {step === "pin-setup"
                    ? "Set your workspace PIN"
                    : step === "pin-confirm"
                      ? "Confirm your PIN"
                      : `Welcome back, ${(data.profile.name || "Jon").split(" ")[0]}`}
                </h1>
                <p>
                  {step === "pin-setup"
                    ? "Choose a six-digit PIN. You will only need to set this once."
                    : step === "pin-confirm"
                      ? "Enter the same six digits to save your PIN."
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
                {step === "pin-confirm" && (
                  <Button
                    kind="text"
                    onClick={() => {
                      pending.current = "";
                      changeStep("pin-setup");
                    }}
                  >
                    Start over
                  </Button>
                )}
                {step === "pin-unlock" && (
                  <Button kind="text" onClick={() => changeStep("recovery")}>
                    Forgot PIN?
                  </Button>
                )}
              </>
            ) : (
              <>
                <ShieldCheck className="pw-auth-symbol" />
                <h1>Reset workspace PIN</h1>
                <p>
                  Confirm your account passphrase to clear your old PIN and set
                  a new six-digit PIN.
                </p>
                <form
                  className="pw-form"
                  onSubmit={async (e) => {
                    e.preventDefault();
                    setError("");
                    try {
                      await api.recoverPin({ password: recoveryPassword });
                      localStorage.removeItem("pw-pin-hash");
                      pinRef.current = null;
                      setPinConfigured(false);
                      setRecoveryPassword("");
                      changeStep("pin-setup");
                    } catch (err) {
                      setError(
                        err.message || "Passphrase verification failed.",
                      );
                    }
                  }}
                >
                  <Field
                    label="Account passphrase"
                    type="password"
                    value={recoveryPassword}
                    onChange={(e) => setRecoveryPassword(e.target.value)}
                    required
                    placeholder="Enter your account passphrase"
                  />
                  {error && (
                    <p className="pw-error" role="alert">
                      {error}
                    </p>
                  )}
                  <Button kind="primary" type="submit">
                    Verify & reset PIN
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
