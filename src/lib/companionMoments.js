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
      tone: "coral",
      dog: "max",
      mascot: "max/poses/max_pose_reminder_01.png",
      eyebrow: "Urgent check-in",
      title:
        overdue.length > 0
          ? `${overdue.length} OVERDUE ${overdue.length === 1 ? "TASK" : "TASKS"}!`
          : `${urgentToday.length} PRIORITY ${urgentToday.length === 1 ? "TASK" : "TASKS"} TODAY!`,
      message:
        preview.length > 0
          ? `Max spotted: ${preview.map((t) => `“${t.title}”`).join(" · ")}. Want to jump in or reschedule?`
          : "Max noticed a few important tasks that need your attention.",
      stats: [
        { label: "Overdue", value: String(overdue.length) },
        { label: "Priority today", value: String(urgentToday.length) },
        { label: "Open tasks", value: String(tasks.length) },
      ],
      primaryAction: { label: "Open Tasks now", path: "/plan/tasks" },
      secondaryAction: { label: "Ask Max to reschedule", assistant: "max" },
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
      dog: "badi",
      mascot: "badi/poses/badi_pose_reminder_01.png",
      eyebrow: "Body & BMI check-in",
      title: latest ? "TIME TO UPDATE BMI!" : "LOG YOUR FIRST BMI!",
      message: latest
        ? `Your last check-in was ${latest.date} (${latest.weight} kg · ${latest.height} cm). Even if nothing changed, logging keeps your trend accurate.`
        : "Record your height & weight once a month so Badi can calculate your BMI and track your progress.",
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
      primaryAction: { label: "Update BMI now", path: "/lifestyle/measurements" },
      secondaryAction: { label: "Log with Badi", assistant: "badi" },
      dismissLabel: "Skip for now",
      count: 1,
    });
  }

  const todayWeekday = new Date(TODAY + "T12:00").toLocaleDateString("en-US", {
    weekday: "short",
  });
  const trainingDays = data.settings?.trainingDays || [];
  const trainedToday = (data.sessions || []).some((s) => s.date === TODAY);
  if (!muted.trainingReminders && trainingDays.includes(todayWeekday) && !trainedToday) {
    const streak = computeWorkoutStreak(data.sessions, trainingDays);
    const nextPreset = (data.presets || []).find((p) => !p.archived);
    reminders.push({
      id: "training-day",
      kind: "reminder",
      tone: "emerald",
      dog: "badi",
      mascot: "badi/costumes/badi_costume_home-workout_01.png",
      eyebrow: "Training day nudge",
      title: "READY TO MOVE TODAY?",
      message: nextPreset
        ? `Today (${todayWeekday}) is on your training rhythm. “${nextPreset.title}” takes about ${nextPreset.duration} min.`
        : `Today (${todayWeekday}) is on your training rhythm. Create a quick preset or start a session with Badi!`,
      stats: [
        { label: "Current streak", value: `${streak}d` },
        { label: "Sessions", value: String((data.sessions || []).length) },
        {
          label: "Next preset",
          value: nextPreset ? `${nextPreset.duration}m` : "New",
        },
      ],
      primaryAction: {
        label: nextPreset ? "Go to Workouts" : "Create a Preset",
        path: nextPreset ? "/lifestyle/workouts" : "/lifestyle/workout-presets",
      },
      secondaryAction: { label: "Ask Badi", assistant: "badi" },
      dismissLabel: "Rest today",
      count: 1,
    });
  }

  const unreadNotifs = (data.activity || []).filter((n) => {
    if (n.read) return false;
    if (
      muted.neonSync &&
      (n.category === "Activity" || /neon|saved on this device/i.test(n.detail || ""))
    )
      return false;
    if (muted.systemAlerts && n.category === "System") return false;
    return true;
  });
  if (!muted.systemAlerts && !muted.neonSync && unreadNotifs.length >= 3) {
    reminders.push({
      id: "unread-notifications",
      kind: "notification",
      tone: "violet",
      dog: "duo",
      mascot: "duo/duo_welcome_01.png",
      eyebrow: "Workspace updates",
      title: `${unreadNotifs.length} NEW UPDATES!`,
      message: `Latest: ${unreadNotifs[0].title}. Review your recent workspace activity or mark everything caught up.`,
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
  const progress = totalDay > 0 ? Math.round((doneToday / totalDay) * 100) : 100;

  return {
    id: "daily-snapshot",
    kind: "celebration",
    tone: "gold",
    dog: "duo",
    mascot:
      doneToday > 0 && openToday === 0
        ? "duo/duo_celebration_01.png"
        : "duo/duo_welcome_01.png",
    eyebrow: "Your live pulse",
    title:
      doneToday > 0 && openToday === 0
        ? "YOU’RE CRUSHING IT!"
        : "MAX & BADI CHECK-IN!",
    message:
      openToday > 0
        ? `You’ve finished ${doneToday} today with ${openToday} left to go. Keep your pace steady!`
        : "Everything scheduled for today is clear! Great time to work on a goal, log a meal, or recharge.",
    progress,
    progressLabel:
      totalDay > 0 ? `${doneToday} of ${totalDay} daily tasks done` : "Day clear",
    stats: [
      { label: "Done today", value: String(doneToday) },
      { label: "Streak", value: `${streak}d` },
      { label: "Today kcal", value: todayKcal ? `${todayKcal}` : "0" },
      { label: "BMI", value: bmi ? String(bmi.bmi) : "—" },
    ],
    primaryAction: { label: "Awesome, let’s go!", closeOnly: true },
    secondaryAction: { label: "Open Tasks", path: "/plan/tasks" },
  };
}
