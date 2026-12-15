import { useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { AnimatePresence, motion } from "motion/react";
import {
  Bell,
  ChevronRight,
  Flame,
  Scale,
  Sparkles,
  Trophy,
  AlertTriangle,
  X,
} from "lucide-react";
import { Button, IconButton, Progress } from "./ui";
import { SPRING_SHEET } from "../lib/motion";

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

  const tone = moment?.tone || "blue";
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

  const visibleStats = (moment?.stats || [])
    .filter((stat) => {
      const v = String(stat?.value ?? "").trim();
      return v !== "" && v !== "0" && v !== "0d" && v !== "—";
    })
    .slice(0, 3);

  return (
    <div className="pw-moment-banner-wrap" aria-live="polite">
      <AnimatePresence mode="wait">
        {moment && (
          <motion.section
            key={moment.id || moment.title}
            role="status"
            aria-labelledby="pw-moment-heading"
            className={`pw-moment-banner tone-${tone} kind-${moment.kind || "update"}`}
            initial={{ opacity: 0, x: 20, scale: 0.98 }}
            animate={{ opacity: 1, x: 0, scale: 1 }}
            exit={{ opacity: 0, x: 16, scale: 0.98 }}
            transition={SPRING_SHEET}
          >
            <div className="pw-moment-banner-head">
              <span className="pw-moment-icon" aria-hidden="true">
                <EyebrowIcon size={15} />
              </span>
              <div className="pw-moment-copy">
                <h2 id="pw-moment-heading">{moment.title}</h2>
                {moment.message && <p>{moment.message}</p>}
                {visibleStats.length > 0 && (
                  <div className="pw-moment-meta pw-tabular">
                    {visibleStats.map((stat, idx) => (
                      <span key={stat.label} className="pw-moment-meta-item">
                        {idx > 0 && <span aria-hidden="true">·</span>}
                        <strong>{stat.value}</strong> {stat.label}
                      </span>
                    ))}
                  </div>
                )}
              </div>
              <IconButton label="Dismiss banner" size="sm" onClick={onClose}>
                <X size={14} />
              </IconButton>
            </div>

            {typeof moment.progress === "number" && (
              <div className="pw-moment-progress">
                <div className="pw-moment-progress-head pw-tabular">
                  <span>{moment.progressLabel || "Daily progress"}</span>
                  <strong>{moment.progress}%</strong>
                </div>
                <Progress value={moment.progress} />
              </div>
            )}

            <div className="pw-moment-actions">
              <Button
                kind="primary"
                size="sm"
                onClick={() => runAction(moment.primaryAction)}
              >
                {moment.primaryAction?.label || "Done"}
              </Button>

              {moment.secondaryAction && (
                <Button
                  kind="ghost"
                  size="sm"
                  onClick={() => runAction(moment.secondaryAction)}
                >
                  {moment.secondaryAction.label}
                </Button>
              )}

              {queueCount > 1 && onNext && (
                <button
                  type="button"
                  className="pw-moment-next pw-tabular"
                  onClick={onNext}
                  aria-label={`Next notification (${queueCount - 1} more)`}
                >
                  <span>+{queueCount - 1}</span>
                  <ChevronRight size={13} />
                </button>
              )}
            </div>
          </motion.section>
        )}
      </AnimatePresence>
    </div>
  );
}
