import { useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { AnimatePresence, motion } from "motion/react";
import {
  ArrowRight,
  Bell,
  Check,
  Flame,
  Scale,
  Sparkles,
  Trophy,
  AlertTriangle,
  X,
} from "lucide-react";
import { Mascot } from "./ui";

const SPARKLES = [
  { id: 1, x: "10%", y: "18%", delay: 0.05, size: 10, color: "#ffd23f" },
  { id: 2, x: "24%", y: "10%", delay: 0.14, size: 8, color: "#ff6b6b" },
  { id: 3, x: "82%", y: "14%", delay: 0.08, size: 12, color: "#38bdf8" },
  { id: 4, x: "90%", y: "34%", delay: 0.2, size: 9, color: "#34d399" },
  { id: 5, x: "14%", y: "78%", delay: 0.16, size: 9, color: "#a78bfa" },
  { id: 6, x: "86%", y: "74%", delay: 0.1, size: 11, color: "#fb923c" },
  { id: 7, x: "52%", y: "8%", delay: 0.22, size: 8, color: "#f472b6" },
  { id: 8, x: "68%", y: "84%", delay: 0.18, size: 9, color: "#facc15" },
];

export default function CompanionMoments({
  moment,
  queueCount = 0,
  onClose,
  onNext,
  onOpenAssistant,
  onMarkAllRead,
}) {
  const navigate = useNavigate();

  useEffect(() => {
    if (!moment) return;
    const onKey = (e) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [moment, onClose]);

  function runAction(action) {
    if (!action) {
      onClose();
      return;
    }
    if (action.markAllRead) {
      onMarkAllRead?.();
      onClose();
      return;
    }
    if (action.assistant) {
      onClose();
      onOpenAssistant?.(action.assistant);
      return;
    }
    if (action.path) {
      onClose();
      navigate(action.path);
      return;
    }
    onClose();
  }

  const tone = moment?.tone || "gold";
  const isCelebration =
    moment?.kind === "celebration" || moment?.kind === "created";
  const EyebrowIcon =
    moment?.kind === "urgent"
      ? AlertTriangle
      : moment?.id === "bmi-checkin"
        ? Scale
        : moment?.id === "training-day"
          ? Flame
          : moment?.kind === "notification"
            ? Bell
            : moment?.kind === "celebration"
              ? Trophy
              : Sparkles;

  return (
    <AnimatePresence>
      {moment && (
        <motion.div
          key={moment.id || moment.title}
          className="pw-moment-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.2 }}
          onClick={(e) => {
            if (e.target === e.currentTarget) onClose();
          }}
        >
          <motion.section
            role="dialog"
            aria-modal="true"
            aria-labelledby="pw-moment-heading"
            className={`pw-moment-card tone-${tone} kind-${moment.kind || "celebration"}`}
            initial={{ opacity: 0, scale: 0.88, y: 28 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.92, y: 18 }}
            transition={{ type: "spring", stiffness: 360, damping: 24 }}
          >
            {isCelebration && (
              <div className="pw-moment-sparkles" aria-hidden="true">
                {SPARKLES.map((s) => (
                  <motion.span
                    key={s.id}
                    className="pw-sparkle"
                    style={{
                      left: s.x,
                      top: s.y,
                      width: s.size,
                      height: s.size,
                      background: s.color,
                    }}
                    initial={{ scale: 0, opacity: 0, y: 10 }}
                    animate={{
                      scale: [0, 1.35, 1],
                      opacity: [0, 1, 0.85],
                      y: [10, -8, -2],
                    }}
                    transition={{
                      duration: 0.7,
                      delay: s.delay,
                      ease: "easeOut",
                    }}
                  />
                ))}
              </div>
            )}

            <button
              type="button"
              className="pw-moment-close"
              aria-label="Close companion overlay"
              onClick={onClose}
            >
              <X size={18} />
            </button>

            <div className="pw-moment-hero">
              <motion.div
                className={`pw-moment-mascot-ring ${moment.dog === "duo" || String(moment.mascot || "").startsWith("duo/") ? "is-duo" : ""}`}
                initial={{ scale: 0.72, rotate: -6 }}
                animate={{ scale: 1, rotate: 0 }}
                transition={{
                  type: "spring",
                  stiffness: 320,
                  damping: 16,
                  delay: 0.06,
                }}
              >
                <Mascot
                  path={moment.mascot}
                  alt={
                    moment.dog === "badi"
                      ? "Badi companion"
                      : moment.dog === "duo"
                        ? "Max and Badi companions"
                        : "Max companion"
                  }
                />
              </motion.div>

              <div className="pw-moment-copy">
                <span className="pw-moment-pill">
                  <EyebrowIcon size={14} />
                  {moment.eyebrow || "Companion moment"}
                </span>
                <h2 id="pw-moment-heading">{moment.title}</h2>
                <p>{moment.message}</p>
              </div>
            </div>

            {typeof moment.progress === "number" && (
              <div className="pw-moment-progress">
                <div className="pw-moment-progress-head">
                  <span>{moment.progressLabel || "Daily progress"}</span>
                  <strong>{moment.progress}%</strong>
                </div>
                <div className="pw-moment-progress-track">
                  <motion.div
                    className="pw-moment-progress-fill"
                    initial={{ width: 0 }}
                    animate={{
                      width: `${Math.min(100, Math.max(0, moment.progress))}%`,
                    }}
                    transition={{
                      duration: 0.65,
                      ease: [0.22, 1, 0.36, 1],
                      delay: 0.14,
                    }}
                  />
                </div>
              </div>
            )}

            {moment.stats?.length > 0 && (
              <div className="pw-moment-stats">
                {moment.stats.map((stat, idx) => (
                  <motion.div
                    key={stat.label}
                    className="pw-moment-stat"
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: 0.12 + idx * 0.06, duration: 0.28 }}
                  >
                    <strong>{stat.value}</strong>
                    <span>{stat.label}</span>
                  </motion.div>
                ))}
              </div>
            )}

            <div className="pw-moment-actions">
              <button
                type="button"
                className="pw-moment-btn primary"
                onClick={() => runAction(moment.primaryAction)}
              >
                {moment.primaryAction?.closeOnly ? (
                  <Check size={18} />
                ) : (
                  <ArrowRight size={18} />
                )}
                <span>{moment.primaryAction?.label || "Awesome!"}</span>
              </button>

              {moment.secondaryAction && (
                <button
                  type="button"
                  className="pw-moment-btn secondary"
                  onClick={() => runAction(moment.secondaryAction)}
                >
                  <span>{moment.secondaryAction.label}</span>
                </button>
              )}

              {queueCount > 1 && onNext ? (
                <button
                  type="button"
                  className="pw-moment-btn ghost"
                  onClick={onNext}
                >
                  Next check-in ({queueCount - 1} more)
                </button>
              ) : moment.dismissLabel ? (
                <button
                  type="button"
                  className="pw-moment-btn ghost"
                  onClick={onClose}
                >
                  {moment.dismissLabel}
                </button>
              ) : null}
            </div>
          </motion.section>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
