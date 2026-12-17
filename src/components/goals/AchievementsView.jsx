import { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { motion } from "motion/react";
import {
  ArrowUpRight,
  Award,
  BookOpen,
  CalendarDays,
  Check,
  Download,
  Sparkles,
  Trophy,
} from "lucide-react";
import { useStore } from "../Store";
import {
  Badge,
  Button,
  Modal,
  PageTitle,
  Progress,
  Segments,
  download,
} from "../ui";
import { FADE_FAST } from "../../lib/motion";
import { playSuccess, playTap } from "../../lib/soundEffects";
import {
  evaluateClientAchievements,
  formatGoalDate,
  getCategoryMeta,
} from "./goalsHelpers";
import GoalInspector from "./GoalInspector";

const DOMAINS = ["All", "Goals", "Plan", "Lifestyle", "Library"];

export default function AchievementsView() {
  const { data, commit, notify } = useStore();
  const navigate = useNavigate();
  const [statusFilter, setStatusFilter] = useState("All");
  const [domainFilter, setDomainFilter] = useState("All");
  const [selectedAward, setSelectedAward] = useState(null);
  const [editingGoalId, setEditingGoalId] = useState(null);

  const awards = useMemo(() => evaluateClientAchievements(data), [data]);
  const earnedCount = useMemo(
    () => awards.filter((a) => a.earned).length,
    [awards],
  );
  const earnedPct = awards.length
    ? Math.round((earnedCount / awards.length) * 100)
    : 0;

  const visibleAwards = useMemo(
    () =>
      awards.filter((a) => {
        if (statusFilter === "Earned" && !a.earned) return false;
        if (statusFilter === "In Progress" && a.earned) return false;
        if (domainFilter !== "All" && a.domain !== domainFilter) return false;
        return true;
      }),
    [awards, statusFilter, domainFilter],
  );

  const completedGoals = useMemo(
    () =>
      (data?.goals || [])
        .filter((g) => !g.archived && g.status === "Completed")
        .sort((a, b) =>
          String(b.completedAt || b.date || "").localeCompare(
            String(a.completedAt || a.date || ""),
          ),
        ),
    [data?.goals],
  );

  const activeProfileBadge = data?.profile?.badge || "";

  // SVG progress ring geometry
  const radius = 30;
  const circumference = 2 * Math.PI * radius;
  const strokeOffset = circumference - (earnedPct / 100) * circumference;

  return (
    <div className="pw-awards-page">
      <PageTitle
        title="Achievements"
        description="Cross-app milestones and memories from the goals you’ve realized."
      />

      {/* Hero Summary Ring */}
      <motion.section
        className="pw-awards-hero"
        initial={{ opacity: 0, y: 6 }}
        animate={{ opacity: 1, y: 0 }}
        transition={FADE_FAST}
      >
        <div className="pw-awards-ring-wrap" aria-hidden="true">
          <svg width="74" height="74" viewBox="0 0 74 74">
            <circle
              className="pw-awards-ring-track"
              cx="37"
              cy="37"
              r={radius}
              strokeWidth="5"
              fill="none"
            />
            <circle
              className="pw-awards-ring-fill"
              cx="37"
              cy="37"
              r={radius}
              strokeWidth="5"
              fill="none"
              strokeDasharray={circumference}
              strokeDashoffset={strokeOffset}
              strokeLinecap="round"
              transform="rotate(-90 37 37)"
            />
          </svg>
          <span className="pw-awards-ring-text pw-tabular">{earnedPct}%</span>
        </div>

        <div className="pw-awards-hero-copy">
          <div className="pw-awards-hero-top">
            <h2>Progress worth remembering.</h2>
            {activeProfileBadge && (
              <span className="pw-awards-pinned-pill">
                <Award size={13} /> Pinned: {activeProfileBadge}
              </span>
            )}
          </div>
          <p className="pw-muted pw-tabular">
            {earnedCount} of {awards.length} awards earned across Goals, Plan,
            Lifestyle, and Library.
          </p>
          <div className="pw-awards-filters">
            <Segments
              items={["All", "Earned", "In Progress"]}
              value={statusFilter}
              onChange={setStatusFilter}
            />
            <div className="pw-awards-domain-pills" role="group" aria-label="Filter by workspace">
              {DOMAINS.map((domain) => (
                <button
                  key={domain}
                  type="button"
                  className={`pw-chip-btn ${domainFilter === domain ? "active" : ""}`}
                  onClick={() => setDomainFilter(domain)}
                >
                  {domain}
                </button>
              ))}
            </div>
          </div>
        </div>
      </motion.section>

      {/* Medallion Grid */}
      <div className="pw-awards-grid">
        {visibleAwards.map((award) => {
          const AwardIcon = award.icon;
          const isPinned = activeProfileBadge === award.title;
          return (
            <motion.button
              type="button"
              key={award.id}
              className={`pw-award-card ${award.earned ? "earned" : "locked"}`}
              onClick={() => {
                playTap();
                setSelectedAward(award);
              }}
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              transition={FADE_FAST}
            >
              <div className="pw-award-card-head">
                <div
                  className={`pw-award-medal ${award.tier.toLowerCase()} ${
                    award.earned ? "earned" : "locked"
                  }`}
                >
                  <AwardIcon size={22} strokeWidth={1.7} />
                </div>
                <div className="pw-award-badges">
                  <span className="pw-award-domain">{award.domain}</span>
                  <Badge tone={award.earned ? "teal" : ""}>
                    <span className="pw-tabular">
                      {award.earned
                        ? isPinned
                          ? "Pinned"
                          : "Earned"
                        : `${Math.min(award.value, award.target)}/${award.target}`}
                    </span>
                  </Badge>
                </div>
              </div>
              <h3>{award.title}</h3>
              <p>{award.condition}</p>
              <div className="pw-award-bar-wrap">
                <div className="pw-award-bar">
                  <span style={{ width: `${award.pct}%` }} />
                </div>
                <span className="pw-award-tier">{award.tier}</span>
              </div>
            </motion.button>
          );
        })}
      </div>

      {/* Completed Goals & Memories Gallery */}
      <section className="pw-memories-section">
        <div className="pw-memories-head">
          <div>
            <h2>
              <BookOpen size={17} /> Completed Goals & Memories
            </h2>
            <p className="pw-muted">
              Every goal you’ve achieved, alongside the notes you want to keep.
            </p>
          </div>
          <Button
            type="button"
            size="sm"
            kind="text"
            icon={ArrowUpRight}
            onClick={() => navigate("/goals/all-goals?stage=achieved")}
          >
            View in All Goals
          </Button>
        </div>

        {completedGoals.length > 0 ? (
          <div className="pw-memories-grid">
            {completedGoals.map((goal) => {
              const cat = getCategoryMeta(goal.category);
              const dateLabel = goal.date
                ? formatGoalDate(goal.date)
                : goal.completedAt
                  ? formatGoalDate(String(goal.completedAt).slice(0, 10))
                  : "Achieved";
              return (
                <article
                  key={goal.id}
                  className="pw-memory-card"
                  onClick={() => setEditingGoalId(goal.id)}
                >
                  {goal.cover ? (
                    <div
                      className="pw-memory-card-cover"
                      style={{ backgroundImage: `url(${goal.cover})` }}
                    />
                  ) : (
                    <div
                      className="pw-memory-card-strip"
                      style={{
                        background: `linear-gradient(120deg, ${cat.soft}, transparent 80%)`,
                      }}
                    />
                  )}
                  <div className="pw-memory-card-body">
                    <div className="pw-memory-card-meta">
                      <span
                        className="pw-goal-cat-pill"
                        style={{ background: cat.soft }}
                      >
                        <span
                          className="pw-goal-cat-dot"
                          style={{ backgroundColor: cat.accent }}
                        />
                        {cat.name}
                      </span>
                      <span className="pw-muted pw-tabular pw-goal-date-chip">
                        <CalendarDays size={12} /> {dateLabel}
                      </span>
                    </div>
                    <h3>{goal.title}</h3>
                    <p
                      className={
                        goal.memory
                          ? "pw-memory-card-quote"
                          : "pw-memory-card-placeholder"
                      }
                    >
                      {goal.memory
                        ? `“${goal.memory}”`
                        : "Add a short reflection on what achieving this meant to you."}
                    </p>
                    <div className="pw-memory-card-foot">
                      <Button
                        type="button"
                        size="sm"
                        kind="text"
                        onClick={(e) => {
                          e.stopPropagation();
                          setEditingGoalId(goal.id);
                        }}
                      >
                        {goal.memory ? "Edit memory" : "Write memory"}
                      </Button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        ) : (
          <div className="pw-memories-empty">
            <Sparkles size={18} />
            <div>
              <strong>Your memory shelf is ready.</strong>
              <p className="pw-muted">
                When you mark a goal Achieved in All Goals, it appears here with
                its cover photo and reflection note.
              </p>
            </div>
            <Button
              type="button"
              size="sm"
              onClick={() => navigate("/goals/all-goals")}
            >
              Open All Goals
            </Button>
          </div>
        )}
      </section>

      {/* Award Detail Modal */}
      {selectedAward && (
        <Modal
          title={selectedAward.title}
          onClose={() => setSelectedAward(null)}
        >
          <div className="pw-trophy-detail">
            <div
              className={`pw-award-medal large ${selectedAward.tier.toLowerCase()} ${
                selectedAward.earned ? "earned" : "locked"
              }`}
            >
              <selectedAward.icon size={32} strokeWidth={1.6} />
            </div>
            <div className="pw-award-detail-pills">
              <Badge>{selectedAward.domain}</Badge>
              <Badge tone={selectedAward.earned ? "teal" : ""}>
                {selectedAward.tier}
              </Badge>
            </div>
            <p>{selectedAward.condition}</p>
            <Progress
              value={selectedAward.pct}
              label={`${Math.min(selectedAward.value, selectedAward.target)} of ${selectedAward.target} · ${selectedAward.earned ? "Unlocked" : "In progress"}`}
            />
            <p className="pw-muted">
              {selectedAward.earned
                ? "Earned in your Folio workspace."
                : "Keep taking steady steps—this unlocks automatically as you progress."}
            </p>
            <div className="pw-award-detail-actions">
              <Button
                type="button"
                icon={ArrowUpRight}
                onClick={() => {
                  const targetRoute = selectedAward.source;
                  setSelectedAward(null);
                  navigate(targetRoute);
                }}
              >
                View source
              </Button>
              <Button
                type="button"
                kind="primary"
                icon={activeProfileBadge === selectedAward.title ? Check : Trophy}
                disabled={!selectedAward.earned}
                onClick={() => {
                  playSuccess();
                  commit("Profile badge updated", (d) => ({
                    ...d,
                    profile: {
                      ...(d?.profile || {}),
                      badge: selectedAward.title,
                    },
                  }));
                  setSelectedAward(null);
                }}
              >
                {activeProfileBadge === selectedAward.title
                  ? "Pinned on profile"
                  : "Pin to profile"}
              </Button>
              <Button
                type="button"
                icon={Download}
                onClick={() => {
                  download(
                    `${selectedAward.id}.txt`,
                    `${selectedAward.title}\n${selectedAward.domain} · ${selectedAward.tier}\n${selectedAward.condition}\n${selectedAward.earned ? "Earned" : `${selectedAward.value}/${selectedAward.target}`} · Folio`,
                  );
                  notify("Achievement record downloaded");
                }}
              >
                Export
              </Button>
            </div>
          </div>
        </Modal>
      )}

      {editingGoalId && (
        <GoalInspector
          goalId={editingGoalId}
          onClose={() => setEditingGoalId(null)}
        />
      )}
    </div>
  );
}
