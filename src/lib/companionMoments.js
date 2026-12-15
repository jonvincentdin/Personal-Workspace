import { TODAY } from "../data/fixtures";

export function computeBmi(weightKg, heightCm) {
  const w = Number(weightKg);
  const h = Number(heightCm) / 100;
  if (!w || !h || h <= 0) return null;
  const bmi = Math.round((w / (h * h)) * 10) / 10;
  const label =
    bmi < 18.5
      ? "Underweight"
      : bmi < 25
        ? "Healthy range"
        : bmi < 30
          ? "Overweight"
          : "Higher range";
  return { bmi, label };
}

export function computeWorkoutStreak(sessions = [], trainingDays = []) {
  if (!sessions.length) return 0;
  const dates = new Set(sessions.map((s) => s.date));
  const sorted = [...dates].sort();
  const start = new Date(sorted[0] + "T12:00");
  const end = new Date(TODAY + "T12:00");
  let count = 0;
  for (const d = new Date(start); d <= end; d.setDate(d.getDate() + 1)) {
    const iso = d.toISOString().slice(0, 10);
    const day = d.toLocaleDateString("en-US", { weekday: "short" });
    if (trainingDays.includes(day)) {
      if (dates.has(iso)) count++;
      else if (iso !== TODAY) count = 0;
    }
  }
  return count;
}

export function buildPendingReminders(data) {
  const reminders = [];
  const muted = data.settings?.mutedNotifications || {};
  const tasks = (data.tasks || []).filter(
    (t) => !t.archived && !["Completed", "Skipped"].includes(t.status),
  );
  const overdue = tasks.filter((t) => t.date && t.date < TODAY);
  const urgentToday = tasks.filter(
    (t) =>
      t.date === TODAY &&
      (t.priority === "Urgent" || t.priority === "High"),
  );
  if (!muted.urgentReminders && (overdue.length > 0 || urgentToday.length > 0)) {
    const totalUrgent = overdue.length + urgentToday.length;
    const preview = [...overdue, ...urgentToday].slice(0, 2);
    reminders.push({
      id: "urgent-tasks",
      kind: "urgent",
      tone: "peach",
      eyebrow: "Schedule reminder",
      title:
        overdue.length > 0
          ? `${overdue.length} overdue ${overdue.length === 1 ? "task" : "tasks"}`
          : `${urgentToday.length} priority ${urgentToday.length === 1 ? "task" : "tasks"} today`,
      message:
        preview.length > 0
          ? `Needs attention: ${preview.map((t) => `“${t.title}”`).join(" · ")}.`
          : "A few important tasks need your attention today.",
      stats: [
        { label: "Overdue", value: String(overdue.length) },
        { label: "Priority today", value: String(urgentToday.length) },
        { label: "Open tasks", value: String(tasks.length) },
      ],
      primaryAction: { label: "Open Tasks", path: "/plan/tasks" },
      secondaryAction: { label: "Reschedule with AI", assistant: "max" },
      dismissLabel: "Later",
      count: totalUrgent,
    });
  }

  const measurements = [...(data.measurements || [])].sort((a, b) =>
    b.date.localeCompare(a.date),
  );
  const latest = measurements[0];
  const currentMonth = TODAY.slice(0, 7);
  const dayOfMonth = Number(TODAY.slice(8, 10));
  const checkInDay = Number(data.settings?.measurementDay || 19);
  const bmiDue =
    !muted.bmiReminders &&
    (!latest ||
      (dayOfMonth >= checkInDay && !latest.date.startsWith(currentMonth)));
  if (bmiDue) {
    const bmiInfo = latest ? computeBmi(latest.weight, latest.height) : null;
    reminders.push({
      id: "bmi-checkin",
      kind: "reminder",
      tone: "teal",
      eyebrow: "Monthly check-in",
      title: latest ? "Time to update measurements" : "Log your first measurement",
      message: latest
        ? `Last logged ${latest.date} (${latest.weight} kg · ${latest.height} cm). Logging keeps your monthly trend accurate.`
        : "Record your height and weight once a month to track BMI and long-term trends.",
      stats: latest
        ? [
            { label: "Last BMI", value: bmiInfo ? String(bmiInfo.bmi) : "—" },
            { label: "Weight", value: `${latest.weight} kg` },
            { label: "Height", value: `${latest.height} cm` },
          ]
        : [
            { label: "Check-in day", value: `Day ${checkInDay}` },
            { label: "Logged", value: "0" },
          ],
      primaryAction: { label: "Update BMI", path: "/lifestyle/measurements" },
      secondaryAction: { label: "Log with AI", assistant: "badi" },
      dismissLabel: "Skip for now",
      count: 1,
    });
  }

  const todayWeekday = new Date(TODAY + "T12:00").toLocaleDateString("en-US", {
    weekday: "short",
  });
  const trainingDays = data.settings?.trainingDays || [];
  const trainedToday = (data.sessions || []).some((s) => s.date === TODAY);
  if (
    !muted.trainingReminders &&
    trainingDays.includes(todayWeekday) &&
    !trainedToday
  ) {
    const streak = computeWorkoutStreak(data.sessions, trainingDays);
    const nextPreset = (data.presets || []).find((p) => !p.archived);
    reminders.push({
      id: "training-day",
      kind: "reminder",
      tone: "teal",
      eyebrow: "Training day",
      title: "Scheduled workout today",
      message: nextPreset
        ? `Today (${todayWeekday}) is on your training rhythm. “${nextPreset.title}” takes about ${nextPreset.duration} min.`
        : `Today (${todayWeekday}) is on your training rhythm. Create a preset or start a session.`,
      stats: [
        { label: "Streak", value: `${streak}d` },
        { label: "Sessions", value: String((data.sessions || []).length) },
        {
          label: "Next preset",
          value: nextPreset ? `${nextPreset.duration}m` : "New",
        },
      ],
      primaryAction: {
        label: nextPreset ? "Open Workouts" : "Create Preset",
        path: nextPreset ? "/lifestyle/workouts" : "/lifestyle/workout-presets",
      },
      secondaryAction: { label: "Ask AI", assistant: "badi" },
      dismissLabel: "Rest today",
      count: 1,
    });
  }

  const unreadNotifs = (data.activity || []).filter((n) => {
    if (n.read) return false;
    if (
      muted.neonSync &&
      (n.category === "Activity" ||
        /neon|saved on this device/i.test(n.detail || ""))
    )
      return false;
    if (muted.systemAlerts && n.category === "System") return false;
    return true;
  });
  if (!muted.systemAlerts && !muted.neonSync && unreadNotifs.length >= 3) {
    reminders.push({
      id: "unread-notifications",
      kind: "notification",
      tone: "blue",
      eyebrow: "Workspace activity",
      title: `${unreadNotifs.length} unread updates`,
      message: `Latest: ${unreadNotifs[0].title}. Review recent activity or mark all as read.`,
      stats: [
        { label: "Unread", value: String(unreadNotifs.length) },
        { label: "Latest", value: unreadNotifs[0].time || "Now" },
      ],
      primaryAction: { label: "Mark all read", markAllRead: true },
      secondaryAction: { label: "Open Plan", path: "/plan/calendar" },
      dismissLabel: "Close",
      count: unreadNotifs.length,
    });
  }

  return reminders;
}

export function buildDailySnapshotMoment(data) {
  const allTasks = (data.tasks || []).filter((t) => !t.archived);
  const doneToday = allTasks.filter(
    (t) =>
      t.status === "Completed" &&
      (t.completedAt?.slice(0, 10) === TODAY || t.date === TODAY),
  ).length;
  const openToday = allTasks.filter(
    (t) =>
      !["Completed", "Skipped"].includes(t.status) && t.date && t.date <= TODAY,
  ).length;
  const todayKcal = (data.meals || [])
    .filter((m) => m.date === TODAY)
    .reduce((sum, m) => sum + Number(m.calories || 0), 0);
  const streak = computeWorkoutStreak(
    data.sessions,
    data.settings?.trainingDays || [],
  );
  const latestMeasure = [...(data.measurements || [])].sort((a, b) =>
    b.date.localeCompare(a.date),
  )[0];
  const bmi = latestMeasure
    ? computeBmi(latestMeasure.weight, latestMeasure.height)
    : null;
  const totalDay = doneToday + openToday;
  const progress =
    totalDay > 0 ? Math.round((doneToday / totalDay) * 100) : 100;

  return {
    id: "daily-snapshot",
    kind: "celebration",
    tone: "teal",
    eyebrow: "Daily summary",
    title:
      doneToday > 0 && openToday === 0
        ? "All scheduled tasks complete"
        : "Today at a glance",
    message:
      openToday > 0
        ? `Completed ${doneToday} today with ${openToday} remaining.`
        : "Everything scheduled for today is clear.",
    progress,
    progressLabel:
      totalDay > 0
        ? `${doneToday} of ${totalDay} daily tasks done`
        : "Schedule clear",
    stats: [
      { label: "Done today", value: String(doneToday) },
      { label: "Streak", value: `${streak}d` },
      { label: "Today kcal", value: todayKcal ? `${todayKcal}` : "0" },
      { label: "BMI", value: bmi ? String(bmi.bmi) : "—" },
    ],
    primaryAction: { label: "Done", closeOnly: true },
    secondaryAction: { label: "Open Tasks", path: "/plan/tasks" },
  };
}
