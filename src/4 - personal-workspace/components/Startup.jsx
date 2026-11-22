import { useEffect, useRef, useState } from "react";
import {
  ArrowRight,
  ArrowLeft,
  Delete,
  Moon,
  Sun,
  ShieldCheck,
  Mail,
} from "lucide-react";
import { Button, IconButton, Field, Mascot } from "./ui";
import { useStore } from "./Store";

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
  const { data, commit } = useStore();
  const [step, setStep] = useState(initial);
  const [code, setCode] = useState("");
  const pending = useRef("");
  const [error, setError] = useState("");
  const [attempts, setAttempts] = useState(0);
  const [cooldown, setCooldown] = useState(0);
  const [name, setName] = useState(data.profile.name);
  const [onboard, setOnboard] = useState(0);
  const isPin = ["pin-setup", "pin-confirm", "pin-unlock"].includes(step);
  useEffect(() => {
    if (step === "splash") {
      const id = setTimeout(() => setStep("welcome"), 3000);
      return () => clearTimeout(id);
    }
  }, [step]);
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
  const enterDigit = (key) => {
    if (cooldown) return;
    if (key === "Backspace") {
      setCode((v) => v.slice(0, -1));
      return;
    }
    if (!/^\d$/.test(key)) return;
    const next = code + key;
    setCode(next);
    setError("");
    if (next.length === 6) {
      if (step === "pin-setup") {
        pending.current = next;
        changeStep("pin-confirm");
      } else if (step === "pin-confirm") {
        if (next === pending.current) {
          pinRef.current = next;
          pending.current = "";
          onEnter();
        } else {
          setCode("");
          setError("Those PINs don’t match. Try the confirmation again.");
        }
      } else if (next === pinRef.current) {
        setCode("");
        onEnter();
      } else {
        setCode("");
        setError("That PIN doesn’t match this session. Please try again.");
        setAttempts((n) => n + 1);
        if (attempts >= 2) {
          setCooldown(15);
          setAttempts(0);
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
        <Brand onClick={() => changeStep("welcome")} />
        <IconButton label="Toggle appearance" onClick={theme}>
          {data.profile.theme === "dark" ? (
            <Sun size={20} />
          ) : (
            <Moon size={20} />
          )}
        </IconButton>
      </header>
      {step === "splash" ? (
        <main
          className="pw-splash-content"
          onClick={() => changeStep("welcome")}
        >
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
          <h1>A quiet place for your day.</h1>
          <div className="pw-intro-progress" />
          <Button
            kind="text"
            onClick={(e) => {
              e.stopPropagation();
              changeStep("welcome");
            }}
          >
            Continue <ArrowRight size={14} />
          </Button>
        </main>
      ) : step === "welcome" ? (
        <main className="pw-welcome">
          <div className="pw-welcome-stage">
            <div className="pw-welcome-art">
              <Mascot
                path="duo/duo_welcome_01.png"
                alt="Max and Badi"
              />
            </div>
            <div className="pw-welcome-copy">
              <h1>Make room for what matters.</h1>
              <p>
                Plans, goals, documents, and everyday wellbeing—together in one
                calm space.
              </p>
              <div className="pw-welcome-actions">
                <Button
                  kind="primary"
                  icon={ArrowRight}
                  onClick={onEnter}
                >
                  Enter workspace
                </Button>
                <Button kind="text" onClick={() => changeStep("sign-in")}>
                  Sign in
                </Button>
              </div>
            </div>
          </div>
        </main>
      ) : (
        <main className="pw-auth-wrap">
          <section className="pw-auth-card">
            <IconButton
              label="Back to welcome"
              onClick={() => changeStep("welcome")}
            >
              <ArrowLeft size={18} />
            </IconButton>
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
                    ? "Make it your own"
                    : step === "pin-confirm"
                      ? "One more time"
                      : "Welcome back, Jon"}
                </h1>
                <p>
                  {step === "pin-setup"
                    ? "Choose a six-digit PIN for this session."
                    : step === "pin-confirm"
                      ? "Enter the same six digits to confirm your PIN."
                      : "Enter your six-digit PIN to return to your workspace."}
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
                      disabled={!!cooldown}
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
                <Button kind="text" onClick={() => changeStep("recovery")}>
                  Forgot PIN?
                </Button>
                <Button kind="text" onClick={() => changeStep("sign-in")}>
                  Switch user
                </Button>
              </>
            ) : step === "verify" ? (
              <>
                <Mail className="pw-auth-symbol" />
                <h1>Check your inbox.</h1>
                <p>
                  Confirm your identity to continue setting up your personal
                  workspace.
                </p>
                <div className="pw-notice">Account: jon@example.com</div>
                <Button kind="primary" onClick={() => changeStep("onboarding")}>
                  Continue verification
                </Button>
                <Button
                  kind="text"
                  onClick={() =>
                    setError("Verification code resent.")
                  }
                >
                  Resend code
                </Button>
                <p role="status">{error}</p>
              </>
            ) : step === "recovery" || step === "forgot-password" ? (
              <>
                <ShieldCheck className="pw-auth-symbol" />
                <h1>Let’s start fresh.</h1>
                <p>
                  Resetting your PIN updates access for your current workspace
                  session.
                </p>
                <Button kind="primary" onClick={() => changeStep("verify")}>
                  Continue recovery
                </Button>
                <Button kind="text" onClick={() => changeStep("sign-in")}>
                  Return to sign-in
                </Button>
              </>
            ) : step === "onboarding" ? (
              <>
                <h1>
                  {
                    [
                      "A space for you.",
                      "Choose your rhythm.",
                      "A little company.",
                    ][onboard]
                  }
                </h1>
                <p>Step {onboard + 1} of 3 · You can change these later.</p>
                {onboard === 0 ? (
                  <>
                    <Field
                      label="Display name"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      maxLength={70}
                    />
                    <Field label="Timezone">
                      <select defaultValue="Asia/Manila">
                        <option>Asia/Manila</option>
                        <option>Asia/Singapore</option>
                        <option>UTC</option>
                      </select>
                    </Field>
                  </>
                ) : onboard === 1 ? (
                  <>
                    <div className="pw-notice">
                      In-app reminders keep your schedule gentle and focused.
                    </div>
                    <Field label="Reminder preference">
                      <select>
                        <option>In-app reminders only</option>
                        <option>Quiet mode</option>
                      </select>
                    </Field>
                    <p>
                      Optional Gmail and Drive connections can be configured
                      anytime in Settings.
                    </p>
                  </>
                ) : (
                  <>
                    <Mascot
                      path="duo/duo_welcome_01.png"
                      alt="Max and Badi"
                      className="pw-onboard-duo"
                    />
                    <p>
                      Max helps with plans and ideas. Badi is here for your
                      Lifestyle workspace.
                    </p>
                  </>
                )}
                <Button
                  kind="primary"
                  onClick={() => {
                    if (onboard < 2) setOnboard(onboard + 1);
                    else {
                      commit(
                        "Profile saved on this device",
                        (d) => ({
                          ...d,
                          profile: {
                            ...d.profile,
                            name: name.trim() || "Jon Vincent Din",
                          },
                        }),
                        null,
                        { undo: false },
                      );
                      changeStep("pin-setup");
                    }
                  }}
                >
                  {onboard === 2 ? "Set up PIN" : "Continue"}
                </Button>
                <Button kind="text" onClick={() => changeStep("pin-setup")}>
                  Skip onboarding
                </Button>
              </>
            ) : (
              <>
                <h1>
                  {step === "register"
                    ? "Your space starts here."
                    : "Good to see you."}
                </h1>
                <p>
                  {step === "register"
                    ? "Create your personal workspace profile."
                    : "A small step into a more organized day."}
                </p>
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    changeStep("verify");
                  }}
                >
                  {step === "register" && (
                    <Field
                      label="Display name"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      required
                      maxLength={70}
                    />
                  )}
                  <Field
                    label="Email"
                    type="email"
                    value="jon@example.com"
                    readOnly
                  />
                  <div className="pw-notice">
                    Your workspace profile is stored locally on this device.
                  </div>
                  <Field
                    label="Passphrase (4+ characters)"
                    type="password"
                    minLength={4}
                    required
                    autoComplete="off"
                    placeholder="Enter your passphrase"
                  />
                  <Button kind="primary" type="submit">
                    {step === "register"
                      ? "Create profile"
                      : "Continue"}{" "}
                    <ArrowRight size={16} />
                  </Button>
                </form>
                <Button
                  kind="text"
                  onClick={() =>
                    changeStep(step === "register" ? "sign-in" : "register")
                  }
                >
                  {step === "register"
                    ? "Already have a profile? Sign in"
                    : "New here? Create a profile"}
                </Button>
                <Button
                  kind="text"
                  onClick={() => changeStep("forgot-password")}
                >
                  Forgot password?
                </Button>
              </>
            )}
            <small className="pw-auth-disclaimer">
              Saved locally on this device.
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
