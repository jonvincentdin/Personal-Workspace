import crypto from "node:crypto";
import { query, withTransaction } from "../db/pool.js";
import { TODAY } from "../src/data/fixtures.js";
import { decryptVaultValue } from "./crypto.js";
import {
  getGoogleConfig,
  getResendConfig,
  getAiConfig,
  fetchAndCacheGooglePicture,
} from "./googleIntegration.js";

export const DEFAULT_PROJECT_COLUMNS = [
  { id: "todo", title: "To Do", done: false },
  { id: "doing", title: "Doing", done: false },
  { id: "done", title: "Done", done: true },
];

export function normalizeProjectColumns(columns) {
  if (!Array.isArray(columns) || columns.length === 0) {
    return DEFAULT_PROJECT_COLUMNS.map((c) => ({ ...c }));
  }
  return columns
    .filter((c) => c && typeof c === "object" && String(c.title || "").trim())
    .map((c, idx) => ({
      id: String(c.id || `col-${idx + 1}`),
      title: String(c.title).trim(),
      done: Boolean(c.done),
    }));
}

export function mapTaskRow(r) {
  return {
    id: r.id,
    title: r.title,
    date: r.scheduled_date || "",
    time: r.scheduled_time || "",
    deadline: r.deadline || "",
    duration: Number(r.duration_minutes || 30),
    priority: r.priority || "None",
    project: r.project_name || "Personal",
    projectId: r.project_id || null,
    columnId: r.column_id || "",
    sortOrder: Number(r.sort_order || 0),
    goalId: r.goal_id || null,
    status: r.status || "To do",
    repeat: r.repeat_rule || "Never",
    days: Array.isArray(r.repeat_days)
      ? r.repeat_days
      : ["Mon", "Tue", "Wed", "Thu", "Fri"],
    interval: Number(r.repeat_interval || 2),
    monthRule: r.month_rule || "Last valid day",
    repeatEnd: r.repeat_end || "",
    missed: r.missed_policy || "Keep overdue",
    notes: r.notes || "",
    checklist: Array.isArray(r.checklist) ? r.checklist : [],
    reminder: r.reminder || "None",
    tags: r.tags || "",
    major: Boolean(r.major),
    vibration: Boolean(r.vibration),
    linkedNote: r.linked_note_id || "",
    attachments: Array.isArray(r.attachments) ? r.attachments : [],
    occurrences:
      r.occurrences && typeof r.occurrences === "object" ? r.occurrences : {},
    completedAt: r.completed_at ? new Date(r.completed_at).toISOString() : null,
    archived: Boolean(r.archived),
    version: Number(r.version || 1),
  };
}

export function mapGoalRow(r) {
  return {
    id: r.id,
    title: r.title,
    category: r.category || "Personal",
    description: r.description || "",
    date: r.target_date || "",
    favorite: Boolean(r.favorite),
    status: r.status || "Planned",
    project: r.linked_project_id || "",
    milestones: Array.isArray(r.milestones) ? r.milestones : [],
    memory: r.memory_note || "",
    cover: r.cover_data || undefined,
    completedAt: r.completed_at ? new Date(r.completed_at).toISOString() : null,
    archived: Boolean(r.archived),
    version: Number(r.version || 1),
  };
}

export function mapProjectRow(r) {
  return {
    id: r.id,
    title: r.title,
    description: r.description || "",
    color: r.color || "#007AFF",
    status: r.status || "active",
    columns: normalizeProjectColumns(r.columns),
    targetDate: r.target_date || "",
    linkedNoteId: r.linked_note_id || "",
    archived: Boolean(r.archived_at),
    version: Number(r.version || 1),
  };
}

export function mapFileRow(r) {
  return {
    id: r.id,
    name: r.name,
    originalName: r.original_name || r.name,
    type: r.type,
    mimeType: r.mime_type || "text/plain",
    folder: r.folder_name ?? "Personal",
    source: r.source || "App copy",
    content: r.content || "",
    storageKey: r.storage_key || null,
    sizeBytes: Number(r.size_bytes || 0),
    modified: r.modified_date || TODAY,
    lastOpenedAt: r.last_opened_at
      ? new Date(r.last_opened_at).toISOString()
      : null,
    favorite: Boolean(r.favorite),
    deleted: Boolean(r.deleted),
    versions: Array.isArray(r.versions) ? r.versions : [],
    annotations:
      r.annotations && typeof r.annotations === "object" ? r.annotations : {},
    version: Number(r.version || 1),
  };
}

export function mapPresetRow(r) {
  return {
    id: r.id,
    title: r.title,
    equipment: r.equipment || "No equipment",
    duration: Number(r.duration_minutes || 20),
    exercises: Array.isArray(r.exercises) ? r.exercises : [],
    archived: Boolean(r.archived),
  };
}

export function mapSessionRow(r) {
  return {
    id: r.id,
    presetId: r.preset_id || null,
    title: r.title,
    date: r.session_date,
    minutes: Number(r.minutes || 20),
    sets: r.sets_logged ? Number(r.sets_logged) : undefined,
    presetSnapshot: r.preset_snapshot || undefined,
  };
}

export function mapMealRow(r) {
  return {
    id: r.id,
    date: r.entry_date,
    meal: r.meal_type,
    name: r.food_name,
    portion: r.portion || "1 serving",
    calories: Number(r.calories || 0),
    protein: Number(r.protein_g || 0),
    notes: r.notes || "",
    photo: r.photo_data || undefined,
  };
}

export function mapMeasurementRow(r) {
  return {
    id: r.id,
    date: r.measured_on,
    weight: Number(r.weight_kg),
    height: Number(r.height_cm),
    notes: r.notes || "",
  };
}

export function mapNotificationRow(r) {
  return {
    id: r.id,
    title: r.title,
    detail: r.detail || "",
    time: r.time_label || "Today",
    category: r.category || "Activity",
    path: r.path || null,
    read: Boolean(r.read),
  };
}

export function getProviderConfigStatus() {
  const google = getGoogleConfig();
  const resend = getResendConfig();
  const ai = getAiConfig();
  return {
    googleOAuthConfigured: google.configured,
    notionOAuthConfigured: Boolean(
      process.env.NOTION_CLIENT_ID && process.env.NOTION_CLIENT_SECRET,
    ),
    smtpConfigured: resend.configured,
    resendConfigured: resend.configured,
    aiConfigured: ai.configured,
    aiManagedByHost: Boolean(process.env.VERCEL),
    aiMode: ai.mode,
    aiProvider: ai.provider,
    aiCloudProvider: ai.cloudProvider,
    aiModel: ai.model,
    aiCloudModel: ai.cloudModel,
    aiBaseUrl: ai.baseUrl,
    cloudAiConfigured: ai.cloudConfigured,
    kosmosConfigured: ai.kosmosConfigured,
    kosmosBaseUrl: ai.kosmosBaseUrl,
    kosmosModel: ai.kosmosModel,
    ollamaConfigured: ai.configured,
  };
}

export const ACHIEVEMENT_DEFINITIONS = [
  [
    "ach-first-dream",
    "First Dream Realized",
    "Complete your first goal.",
    "Bronze",
    1,
    "/goals/all-goals?stage=achieved",
  ],
  [
    "ach-milestone-maker",
    "Milestone Maker",
    "Check off five goal milestones.",
    "Bronze",
    5,
    "/goals/all-goals?view=roadmap",
  ],
  [
    "ach-memory-keeper",
    "Memory Keeper",
    "Write reflection memories on two completed goals.",
    "Silver",
    2,
    "/goals/achievements",
  ],
  [
    "ach-dream-architect",
    "Dream Architect",
    "Achieve three goals.",
    "Gold",
    3,
    "/goals/all-goals?stage=achieved",
  ],
  [
    "ach-big-task",
    "Big Task Complete",
    "Complete a task marked as a major milestone.",
    "Bronze",
    1,
    "/plan/tasks?view=completed",
  ],
  [
    "ach-task-momentum",
    "Task Momentum",
    "Complete ten tasks across your workspace.",
    "Silver",
    10,
    "/plan/tasks?view=completed",
  ],
  [
    "ach-project-finisher",
    "Project Finisher",
    "Complete every task in a project board.",
    "Silver",
    1,
    "/plan/projects",
  ],
  [
    "ach-board-builder",
    "Board Builder",
    "Connect a goal to a live Plan project.",
    "Bronze",
    1,
    "/plan/projects",
  ],
  [
    "ach-strong-start",
    "A Strong Start",
    "Finish your first workout.",
    "Bronze",
    1,
    "/lifestyle/streaks",
  ],
  [
    "ach-workout-consistency",
    "Workout Consistency",
    "Log workouts on seven distinct training dates.",
    "Silver",
    7,
    "/lifestyle/streaks",
  ],
  [
    "ach-mindful-fuel",
    "Mindful Fuel",
    "Log five meals in Nutrition.",
    "Bronze",
    5,
    "/lifestyle/nutrition",
  ],
  [
    "ach-library-author",
    "Library Author",
    "Create or save three files in Library.",
    "Bronze",
    3,
    "/workspace/app-drive",
  ],
];

let achievementDefsEnsured = false;

export async function ensureAchievementDefinitions(client) {
  if (achievementDefsEnsured) return;
  const existing = await client.query(
    "SELECT id, title, condition_text, tier, target_value, source_path FROM achievement_definitions",
  );
  const byId = new Map(existing.rows.map((r) => [r.id, r]));
  const needsSync = ACHIEVEMENT_DEFINITIONS.some(
    ([id, title, cond, tier, target, src]) => {
      const cur = byId.get(id);
      return (
        !cur ||
        cur.title !== title ||
        cur.condition_text !== cond ||
        cur.tier !== tier ||
        Number(cur.target_value) !== Number(target) ||
        cur.source_path !== src
      );
    },
  );
  if (!needsSync) {
    achievementDefsEnsured = true;
    return;
  }
  await client.query(
    "SELECT pg_advisory_xact_lock(hashtext('folio:achievement_definitions'))",
  );
  for (const [id, title, cond, tier, target, src] of ACHIEVEMENT_DEFINITIONS) {
    await client.query(
      `INSERT INTO achievement_definitions (id, title, condition_text, tier, target_value, source_path)
       VALUES ($1,$2,$3,$4,$5,$6)
       ON CONFLICT (id) DO UPDATE SET
         title = EXCLUDED.title,
         condition_text = EXCLUDED.condition_text,
         tier = EXCLUDED.tier,
         target_value = EXCLUDED.target_value,
         source_path = EXCLUDED.source_path
       WHERE (achievement_definitions.title, achievement_definitions.condition_text, achievement_definitions.tier, achievement_definitions.target_value, achievement_definitions.source_path)
             IS DISTINCT FROM
             (EXCLUDED.title, EXCLUDED.condition_text, EXCLUDED.tier, EXCLUDED.target_value, EXCLUDED.source_path)`,
      [id, title, cond, tier, target, src],
    );
  }
  achievementDefsEnsured = true;
}

export async function evaluateAchievements(client, userId) {
  await ensureAchievementDefinitions(client);

  const goalsRes = await client.query(
    "SELECT id, status, milestones, memory_note, linked_project_id FROM goals WHERE user_id = $1 AND deleted_at IS NULL AND archived = FALSE",
    [userId],
  );
  const tasksRes = await client.query(
    "SELECT id, major, status FROM tasks WHERE user_id = $1 AND deleted_at IS NULL AND archived = FALSE AND status = 'Completed'",
    [userId],
  );
  const projectsRes = await client.query(
    `SELECT p.id, p.status,
            COUNT(t.id) FILTER (WHERE t.deleted_at IS NULL AND t.archived = FALSE) AS total_tasks,
            COUNT(t.id) FILTER (WHERE t.deleted_at IS NULL AND t.archived = FALSE AND t.status = 'Completed') AS done_tasks
     FROM projects p
     LEFT JOIN tasks t ON t.project_id = p.id AND t.user_id = p.user_id
     WHERE p.user_id = $1
     GROUP BY p.id, p.status`,
    [userId],
  );
  const sessionsRes = await client.query(
    "SELECT id, session_date FROM workout_sessions WHERE user_id = $1",
    [userId],
  );
  const mealsRes = await client.query(
    "SELECT id FROM nutrition_entries WHERE user_id = $1",
    [userId],
  );
  const filesRes = await client.query(
    "SELECT id FROM files WHERE user_id = $1 AND deleted_at IS NULL",
    [userId],
  );

  const completedGoals = goalsRes.rows.filter((g) => g.status === "Completed");
  const doneMilestonesCount = goalsRes.rows.reduce((sum, g) => {
    const ms = Array.isArray(g.milestones) ? g.milestones : [];
    return sum + ms.filter((m) => m && m.done).length;
  }, 0);
  const memoryGoals = completedGoals.filter(
    (g) => String(g.memory_note || "").trim().length > 0,
  );
  const linkedProjectGoals = goalsRes.rows.filter(
    (g) => String(g.linked_project_id || "").trim().length > 0,
  );

  const majorDoneTasks = tasksRes.rows.filter((t) => Boolean(t.major));
  const completedProjects = projectsRes.rows.filter(
    (p) =>
      p.status === "completed" ||
      (Number(p.total_tasks) > 0 &&
        Number(p.done_tasks) === Number(p.total_tasks)),
  );
  const distinctWorkoutDates = new Set(
    sessionsRes.rows.map((s) => s.session_date),
  );

  const awards = [];
  if (completedGoals.length >= 1) {
    awards.push(["ach-first-dream", "goal", completedGoals[0].id]);
  }
  if (doneMilestonesCount >= 5) {
    awards.push(["ach-milestone-maker", "goal", goalsRes.rows[0]?.id || "milestones"]);
  }
  if (memoryGoals.length >= 2) {
    awards.push(["ach-memory-keeper", "goal", memoryGoals[0].id]);
  }
  if (completedGoals.length >= 3) {
    awards.push(["ach-dream-architect", "goal", completedGoals[0].id]);
  }
  if (majorDoneTasks.length >= 1) {
    awards.push(["ach-big-task", "task", majorDoneTasks[0].id]);
  }
  if (tasksRes.rows.length >= 10) {
    awards.push(["ach-task-momentum", "task", tasksRes.rows[0].id]);
  }
  if (completedProjects.length >= 1) {
    awards.push(["ach-project-finisher", "project", completedProjects[0].id]);
  }
  if (linkedProjectGoals.length >= 1) {
    awards.push(["ach-board-builder", "goal", linkedProjectGoals[0].id]);
  }
  if (sessionsRes.rowCount >= 1) {
    awards.push(["ach-strong-start", "workout_session", sessionsRes.rows[0].id]);
  }
  if (distinctWorkoutDates.size >= 7) {
    awards.push([
      "ach-workout-consistency",
      "workout_session",
      sessionsRes.rows[0]?.id || "streak",
    ]);
  }
  if (mealsRes.rowCount >= 5) {
    awards.push(["ach-mindful-fuel", "nutrition_entry", mealsRes.rows[0].id]);
  }
  if (filesRes.rowCount >= 3) {
    awards.push(["ach-library-author", "file", filesRes.rows[0].id]);
  }

  for (const [achId, srcType, srcId] of awards) {
    await client.query(
      `INSERT INTO user_achievements (id, user_id, achievement_id, source_type, source_id)
       VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (user_id, achievement_id) DO NOTHING`,
      [crypto.randomUUID(), userId, achId, srcType, srcId],
    );
  }
}

export async function getWorkspaceState(userId) {
  const [
    userRes,
    settingsRes,
    tasksRes,
    goalsRes,
    projectsRes,
    filesRes,
    foldersRes,
    presetsRes,
    sessionsRes,
    mealsRes,
    measurementsRes,
    notificationsRes,
    connRes,
    earnedAchRes,
  ] = await Promise.all([
    query("SELECT * FROM users WHERE id = $1", [userId]),
    query("SELECT * FROM user_settings WHERE user_id = $1", [userId]),
    query(
      "SELECT * FROM tasks WHERE user_id = $1 AND deleted_at IS NULL ORDER BY sort_order ASC, created_at ASC",
      [userId],
    ),
    query(
      "SELECT * FROM goals WHERE user_id = $1 AND deleted_at IS NULL ORDER BY created_at ASC",
      [userId],
    ),
    query("SELECT * FROM projects WHERE user_id = $1 ORDER BY created_at ASC", [
      userId,
    ]),
    query("SELECT * FROM files WHERE user_id = $1 ORDER BY created_at ASC", [
      userId,
    ]),
    query(
      "SELECT * FROM folders WHERE user_id = $1 AND deleted_at IS NULL ORDER BY created_at ASC",
      [userId],
    ),
    query(
      "SELECT * FROM workout_presets WHERE user_id = $1 ORDER BY created_at ASC",
      [userId],
    ),
    query(
      "SELECT * FROM workout_sessions WHERE user_id = $1 ORDER BY session_date ASC, created_at ASC",
      [userId],
    ),
    query(
      "SELECT * FROM nutrition_entries WHERE user_id = $1 ORDER BY created_at ASC",
      [userId],
    ),
    query(
      "SELECT * FROM measurements WHERE user_id = $1 ORDER BY measured_on ASC, created_at ASC",
      [userId],
    ),
    query(
      "SELECT * FROM notifications WHERE user_id = $1 AND archived_at IS NULL ORDER BY created_at DESC LIMIT 100",
      [userId],
    ),
    query("SELECT * FROM connected_accounts WHERE user_id = $1", [userId]),
    query("SELECT * FROM user_achievements WHERE user_id = $1", [userId]),
  ]);

  const u = userRes.rows[0];
  const s = settingsRes.rows[0] || {};
  const providerStatus = getProviderConfigStatus();

  const connections = {
    drive: false,
    notion: false,
    gmail1: false,
    gmail2: false,
  };
  for (const row of connRes.rows) {
    if (row.status === "connected") {
      connections[row.account_key] = true;
    }
  }
  const driveRows = connRes.rows.filter(
    (row) => row.provider === "google_drive" && row.status === "connected",
  );
  const driveAccounts = (
    await Promise.all(
      driveRows.map(async (row) => {
        let picture = "";
        if (row.token_encrypted) {
          try {
            const payload = JSON.parse(decryptVaultValue(row.token_encrypted));
            picture = typeof payload?.picture === "string" ? payload.picture : "";
          } catch {
            picture = "";
          }
        }
        if (!picture && row.token_encrypted) {
          picture = await fetchAndCacheGooglePicture(userId, row.account_key).catch(
            () => "",
          );
        }
        return {
          key: row.account_key,
          label: row.account_label,
          email: row.account_email,
          picture,
        };
      }),
    )
  ).sort(
    (a, b) =>
      (a.email || "").localeCompare(b.email || "") ||
      a.key.localeCompare(b.key),
  );
  connections.drive = driveAccounts.length > 0;

  return {
    tasks: tasksRes.rows.map(mapTaskRow),
    goals: goalsRes.rows.map(mapGoalRow),
    projects: projectsRes.rows.map(mapProjectRow),
    files: filesRes.rows.map(mapFileRow),
    folders: foldersRes.rows.map((f) => f.name),
    presets: presetsRes.rows.map(mapPresetRow),
    sessions: sessionsRes.rows.map(mapSessionRow),
    meals: mealsRes.rows.map(mapMealRow),
    measurements: measurementsRes.rows.map(mapMeasurementRow),
    activity: notificationsRes.rows.map(mapNotificationRow),
    earnedAchievements: earnedAchRes.rows.map((a) => ({
      achievementId: a.achievement_id,
      earnedAt: a.earned_at,
      sourceType: a.source_type,
      sourceId: a.source_id,
    })),
    profile: {
      id: u?.id,
      email: u?.email || "jon@example.com",
      name: u?.display_name || "Jon Vincent Din",
      bio: u?.bio || "Making room for what matters.",
      timezone: u?.timezone || "Asia/Manila",
      dateFormat: u?.date_format || "Month day, year",
      firstDay: u?.first_day || "Monday",
      theme: u?.theme || "light",
      quiet: Boolean(u?.quiet_mode),
      companionName: u?.companion_name || "Folio AI",
      badge: u?.badge || undefined,
    },
    settings: {
      syncEnabled: s.sync_enabled ?? true,
      mode: s.sync_mode || "Automatic",
      scheduled: s.scheduled_sync ?? true,
      interval: Number(s.sync_interval_minutes || 10),
      afterAction: s.sync_after_action ?? true,
      reconnect: s.sync_on_reconnect ?? true,
      offline: Boolean(s.offline_mode),
      permission: s.notification_permission || "Not requested",
      threshold: s.important_threshold || "High and Urgent",
      quietHours: s.quiet_hours || "22:00–07:00",
      vibration: Boolean(s.vibration),
      trainingDays: Array.isArray(s.training_days)
        ? s.training_days
        : ["Mon", "Wed", "Fri"],
      measurementDay: Number(s.measurement_day || 19),
      autoLock: s.auto_lock || "Off",
      nutritionUnit: s.nutrition_unit || "kcal",
      measurementUnits: s.measurement_units || "Metric",
      extraGmail: Array.isArray(s.extra_gmail) ? s.extra_gmail : [],
    },
    connections,
    driveAccounts,
    providerStatus,
  };
}

export async function syncWorkspaceSnapshot(userId, snapshot, knownLibrary) {
  return withTransaction(async (client) => {
    const knownFolders = Array.isArray(knownLibrary?.folders) ? knownLibrary.folders : [];
    const knownFiles = Array.isArray(knownLibrary?.files) ? knownLibrary.files : [];
    if (Array.isArray(snapshot.folders) || Array.isArray(snapshot.files)) {
      await client.query("SELECT pg_advisory_xact_lock(hashtext($1))", [userId]);
    }
    if (snapshot.profile) {
      const p = snapshot.profile;
      await client.query(
        `UPDATE users SET
          display_name = COALESCE($2, display_name),
          bio = COALESCE($3, bio),
          timezone = COALESCE($4, timezone),
          date_format = COALESCE($5, date_format),
          first_day = COALESCE($6, first_day),
          theme = COALESCE($7, theme),
          quiet_mode = COALESCE($8, quiet_mode),
          companion_name = COALESCE($9, companion_name),
          badge = COALESCE($10, badge),
          updated_at = NOW()
        WHERE id = $1`,
        [
          userId,
          p.name,
          p.bio,
          p.timezone,
          p.dateFormat,
          p.firstDay,
          p.theme,
          p.quiet,
          p.companionName,
          p.badge || null,
        ],
      );
    }

    if (snapshot.settings) {
      const s = snapshot.settings;
      await client.query(
        `INSERT INTO user_settings (
          user_id, sync_enabled, sync_mode, scheduled_sync, sync_interval_minutes,
          sync_after_action, sync_on_reconnect, offline_mode, notification_permission,
          important_threshold, quiet_hours, vibration, training_days, measurement_day,
          auto_lock, nutrition_unit, measurement_units, extra_gmail, updated_at
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,NOW())
        ON CONFLICT (user_id) DO UPDATE SET
          sync_enabled = EXCLUDED.sync_enabled,
          sync_mode = EXCLUDED.sync_mode,
          scheduled_sync = EXCLUDED.scheduled_sync,
          sync_interval_minutes = EXCLUDED.sync_interval_minutes,
          sync_after_action = EXCLUDED.sync_after_action,
          sync_on_reconnect = EXCLUDED.sync_on_reconnect,
          offline_mode = EXCLUDED.offline_mode,
          notification_permission = EXCLUDED.notification_permission,
          important_threshold = EXCLUDED.important_threshold,
          quiet_hours = EXCLUDED.quiet_hours,
          vibration = EXCLUDED.vibration,
          training_days = EXCLUDED.training_days,
          measurement_day = EXCLUDED.measurement_day,
          auto_lock = EXCLUDED.auto_lock,
          nutrition_unit = EXCLUDED.nutrition_unit,
          measurement_units = EXCLUDED.measurement_units,
          extra_gmail = EXCLUDED.extra_gmail,
          updated_at = NOW()`,
        [
          userId,
          s.syncEnabled ?? true,
          s.mode || "Automatic",
          s.scheduled ?? true,
          Number(s.interval || 10),
          s.afterAction ?? true,
          s.reconnect ?? true,
          Boolean(s.offline),
          s.permission || "Not requested",
          s.threshold || "High and Urgent",
          s.quietHours || "22:00–07:00",
          Boolean(s.vibration),
          JSON.stringify(s.trainingDays || ["Mon", "Wed", "Fri"]),
          Number(s.measurementDay || 19),
          s.autoLock || "Off",
          s.nutritionUnit || "kcal",
          s.measurementUnits || "Metric",
          JSON.stringify(s.extraGmail || []),
        ],
      );
    }

    if (Array.isArray(snapshot.tasks)) {
      const keepIds = snapshot.tasks.map((t) => t.id);
      if (keepIds.length) {
        await client.query(
          "DELETE FROM tasks WHERE user_id = $1 AND NOT (id = ANY($2::text[]))",
          [userId, keepIds],
        );
      } else {
        await client.query("DELETE FROM tasks WHERE user_id = $1", [userId]);
      }
      for (const t of snapshot.tasks) {
        await client.query(
          `INSERT INTO tasks (
            id, user_id, project_name, project_id, column_id, sort_order, goal_id, title, notes, status, priority,
            scheduled_date, scheduled_time, deadline, duration_minutes,
            repeat_rule, repeat_days, repeat_interval, month_rule, repeat_end,
            missed_policy, reminder, tags, major, vibration, linked_note_id,
            checklist, attachments, occurrences, completed_at, archived, updated_at
          ) VALUES (
            $1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24,$25,$26,$27,$28,$29,$30,$31,NOW()
          )
          ON CONFLICT (id) DO UPDATE SET
            project_name = EXCLUDED.project_name,
            project_id = EXCLUDED.project_id,
            column_id = EXCLUDED.column_id,
            sort_order = EXCLUDED.sort_order,
            goal_id = EXCLUDED.goal_id,
            title = EXCLUDED.title,
            notes = EXCLUDED.notes,
            status = EXCLUDED.status,
            priority = EXCLUDED.priority,
            scheduled_date = EXCLUDED.scheduled_date,
            scheduled_time = EXCLUDED.scheduled_time,
            deadline = EXCLUDED.deadline,
            duration_minutes = EXCLUDED.duration_minutes,
            repeat_rule = EXCLUDED.repeat_rule,
            repeat_days = EXCLUDED.repeat_days,
            repeat_interval = EXCLUDED.repeat_interval,
            month_rule = EXCLUDED.month_rule,
            repeat_end = EXCLUDED.repeat_end,
            missed_policy = EXCLUDED.missed_policy,
            reminder = EXCLUDED.reminder,
            tags = EXCLUDED.tags,
            major = EXCLUDED.major,
            vibration = EXCLUDED.vibration,
            linked_note_id = EXCLUDED.linked_note_id,
            checklist = EXCLUDED.checklist,
            attachments = EXCLUDED.attachments,
            occurrences = EXCLUDED.occurrences,
            completed_at = EXCLUDED.completed_at,
            archived = EXCLUDED.archived,
            version = tasks.version + 1,
            updated_at = NOW()
          WHERE tasks.user_id = $2`,
          [
            t.id,
            userId,
            t.project || "Personal",
            t.projectId || null,
            t.columnId || "",
            Number(t.sortOrder || 0),
            t.goalId || null,
            t.title,
            t.notes || "",
            t.status || "To do",
            t.priority || "None",
            t.date || "",
            t.time || "",
            t.deadline || "",
            Number(t.duration || 30),
            t.repeat || "Never",
            JSON.stringify(t.days || ["Mon", "Tue", "Wed", "Thu", "Fri"]),
            Number(t.interval || 2),
            t.monthRule || "Last valid day",
            t.repeatEnd || "",
            t.missed || "Keep overdue",
            t.reminder || "None",
            t.tags || "",
            Boolean(t.major),
            Boolean(t.vibration),
            t.linkedNote || "",
            JSON.stringify(t.checklist || []),
            JSON.stringify(t.attachments || []),
            JSON.stringify(t.occurrences || {}),
            t.completedAt ? new Date(t.completedAt).toISOString() : null,
            Boolean(t.archived),
          ],
        );
      }
    }

    if (Array.isArray(snapshot.goals)) {
      const keepGoalIds = snapshot.goals.map((g) => g.id);
      if (keepGoalIds.length) {
        await client.query(
          "DELETE FROM goals WHERE user_id = $1 AND NOT (id = ANY($2::text[]))",
          [userId, keepGoalIds],
        );
      } else {
        await client.query("DELETE FROM goals WHERE user_id = $1", [userId]);
      }
      for (const g of snapshot.goals) {
        await client.query(
          `INSERT INTO goals (
            id, user_id, title, category, description, target_date, status,
            favorite, linked_project_id, milestones, memory_note, cover_data,
            completed_at, archived, updated_at
          ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,NOW())
          ON CONFLICT (id) DO UPDATE SET
            title = EXCLUDED.title,
            category = EXCLUDED.category,
            description = EXCLUDED.description,
            target_date = EXCLUDED.target_date,
            status = EXCLUDED.status,
            favorite = EXCLUDED.favorite,
            linked_project_id = EXCLUDED.linked_project_id,
            milestones = EXCLUDED.milestones,
            memory_note = EXCLUDED.memory_note,
            cover_data = COALESCE(EXCLUDED.cover_data, goals.cover_data),
            completed_at = EXCLUDED.completed_at,
            archived = EXCLUDED.archived,
            version = goals.version + 1,
            updated_at = NOW()
          WHERE goals.user_id = $2`,
          [
            g.id,
            userId,
            g.title,
            g.category || "Personal",
            g.description || "",
            g.date || "",
            g.status || "Planned",
            Boolean(g.favorite),
            g.project || "",
            JSON.stringify(g.milestones || []),
            g.memory || "",
            g.cover || null,
            g.status === "Completed"
              ? g.completedAt || new Date().toISOString()
              : null,
            Boolean(g.archived),
          ],
        );
      }
    }

    if (Array.isArray(snapshot.projects)) {
      const keepProjectIds = snapshot.projects.map((p) => p?.id).filter(Boolean);
      if (keepProjectIds.length > 0) {
        await client.query(
          "DELETE FROM projects WHERE user_id = $1 AND NOT (id = ANY($2::text[]))",
          [userId, keepProjectIds],
        );
      } else {
        await client.query("DELETE FROM projects WHERE user_id = $1", [userId]);
      }
      for (const p of snapshot.projects) {
        await client.query(
          `INSERT INTO projects (
             id, user_id, title, description, color, status, columns, target_date, linked_note_id, archived_at, updated_at
           )
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,NOW())
           ON CONFLICT (id) DO UPDATE SET
             title = EXCLUDED.title,
             description = EXCLUDED.description,
             color = EXCLUDED.color,
             status = EXCLUDED.status,
             columns = EXCLUDED.columns,
             target_date = EXCLUDED.target_date,
             linked_note_id = EXCLUDED.linked_note_id,
             archived_at = EXCLUDED.archived_at,
             version = projects.version + 1,
             updated_at = NOW()
           WHERE projects.user_id = $2`,
          [
            p.id,
            userId,
            p.title,
            p.description || "",
            p.color || "#007AFF",
            p.status || "active",
            JSON.stringify(normalizeProjectColumns(p.columns)),
            p.targetDate || "",
            p.linkedNoteId || "",
            p.archived ? new Date().toISOString() : null,
          ],
        );
      }
    }

    if (Array.isArray(snapshot.folders)) {
      const cleanFolders = Array.from(
        new Set(
          snapshot.folders
            .filter((f) => typeof f === "string" && f.trim())
            .map((f) => f.trim()),
        ),
      );
      for (const folderName of cleanFolders) {
        await client.query(
          `INSERT INTO folders (id, user_id, name, source, deleted_at)
           VALUES ($1, $2, $3, 'app', NULL)
           ON CONFLICT (user_id, name) DO UPDATE SET deleted_at = NULL`,
          [crypto.randomUUID(), userId, folderName],
        );
      }
      if (cleanFolders.length) {
        await client.query(
          `UPDATE folders
           SET deleted_at = NOW()
           WHERE user_id = $1 AND deleted_at IS NULL AND NOT (name = ANY($2::text[]))
             AND (source <> 'google-drive-import' OR name = ANY($3::text[]))`,
          [userId, cleanFolders, knownFolders],
        );
      }
    }

    if (Array.isArray(snapshot.files)) {
      const keepFileIds = snapshot.files.map((f) => f.id);
      const hasKnownFiles = Array.isArray(knownLibrary?.files);
      await client.query(
        hasKnownFiles
          ? `DELETE FROM files WHERE user_id = $1 AND NOT (id = ANY($2::text[]))
               AND id = ANY($3::text[])`
          : `DELETE FROM files WHERE user_id = $1 AND NOT (id = ANY($2::text[]))`,
        hasKnownFiles ? [userId, keepFileIds, knownFiles] : [userId, keepFileIds],
      );
      for (const f of snapshot.files) {
        await client.query(
          `INSERT INTO files (
            id, user_id, folder_name, name, original_name, type, source,
            content, favorite, versions, annotations, modified_date, deleted, updated_at
          ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,NOW())
          ON CONFLICT (id) DO UPDATE SET
            folder_name = EXCLUDED.folder_name,
            name = EXCLUDED.name,
            content = EXCLUDED.content,
            favorite = EXCLUDED.favorite,
            versions = EXCLUDED.versions,
            annotations = EXCLUDED.annotations,
            modified_date = EXCLUDED.modified_date,
            deleted = EXCLUDED.deleted,
            version = files.version + 1,
            updated_at = NOW()
          WHERE files.user_id = $2`,
          [
            f.id,
            userId,
            f.folder ?? "Personal",
            f.name,
            f.originalName || f.name,
            f.type,
            f.source || "App copy",
            f.content || "",
            Boolean(f.favorite),
            JSON.stringify(f.versions || []),
            JSON.stringify(f.annotations || {}),
            f.modified || TODAY,
            Boolean(f.deleted),
          ],
        );
      }
    }

    if (Array.isArray(snapshot.presets)) {
      const keepPresetIds = snapshot.presets.map((p) => p?.id).filter(Boolean);
      if (keepPresetIds.length > 0) {
        await client.query(
          "UPDATE workout_sessions SET preset_id = NULL WHERE user_id = $1 AND preset_id IS NOT NULL AND NOT (preset_id = ANY($2::text[]))",
          [userId, keepPresetIds],
        );
        await client.query(
          "DELETE FROM workout_presets WHERE user_id = $1 AND NOT (id = ANY($2::text[]))",
          [userId, keepPresetIds],
        );
      } else {
        await client.query(
          "UPDATE workout_sessions SET preset_id = NULL WHERE user_id = $1",
          [userId],
        );
        await client.query("DELETE FROM workout_presets WHERE user_id = $1", [userId]);
      }
      for (const p of snapshot.presets) {
        await client.query(
          `INSERT INTO workout_presets (id, user_id, title, equipment, duration_minutes, exercises, archived, updated_at)
           VALUES ($1,$2,$3,$4,$5,$6,$7,NOW())
           ON CONFLICT (id) DO UPDATE SET
             title = EXCLUDED.title,
             equipment = EXCLUDED.equipment,
             duration_minutes = EXCLUDED.duration_minutes,
             exercises = EXCLUDED.exercises,
             archived = EXCLUDED.archived,
             updated_at = NOW()
           WHERE workout_presets.user_id = $2`,
          [
            p.id,
            userId,
            p.title,
            p.equipment || "No equipment",
            Number(p.duration || 20),
            JSON.stringify(p.exercises || []),
            Boolean(p.archived),
          ],
        );
      }
    }

    if (Array.isArray(snapshot.sessions)) {
      for (const s of snapshot.sessions) {
        await client.query(
          `INSERT INTO workout_sessions (id, user_id, preset_id, title, session_date, minutes, sets_logged, preset_snapshot)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
           ON CONFLICT (id) DO NOTHING`,
          [
            s.id,
            userId,
            s.presetId || null,
            s.title,
            s.date || TODAY,
            Number(s.minutes || 20),
            s.sets ? Number(s.sets) : null,
            s.presetSnapshot ? JSON.stringify(s.presetSnapshot) : null,
          ],
        );
      }
    }

    if (Array.isArray(snapshot.meals)) {
      const keepMealIds = snapshot.meals.map((m) => m.id);
      if (keepMealIds.length) {
        await client.query(
          "DELETE FROM nutrition_entries WHERE user_id = $1 AND NOT (id = ANY($2::text[]))",
          [userId, keepMealIds],
        );
      } else {
        await client.query(
          "DELETE FROM nutrition_entries WHERE user_id = $1",
          [userId],
        );
      }
      for (const m of snapshot.meals) {
        await client.query(
          `INSERT INTO nutrition_entries (
            id, user_id, entry_date, meal_type, food_name, portion, calories, protein_g, notes, photo_data, updated_at
          ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,NOW())
          ON CONFLICT (id) DO UPDATE SET
            entry_date = EXCLUDED.entry_date,
            meal_type = EXCLUDED.meal_type,
            food_name = EXCLUDED.food_name,
            portion = EXCLUDED.portion,
            calories = EXCLUDED.calories,
            protein_g = EXCLUDED.protein_g,
            notes = EXCLUDED.notes,
            photo_data = COALESCE(EXCLUDED.photo_data, nutrition_entries.photo_data),
            updated_at = NOW()
          WHERE nutrition_entries.user_id = $2`,
          [
            m.id,
            userId,
            m.date || TODAY,
            m.meal || "Breakfast",
            m.name,
            m.portion || "1 serving",
            Number(m.calories || 0),
            Number(m.protein || 0),
            m.notes || "",
            m.photo || null,
          ],
        );
      }
    }

    if (Array.isArray(snapshot.measurements)) {
      const keepMeasIds = snapshot.measurements.map((b) => b?.id).filter(Boolean);
      if (keepMeasIds.length > 0) {
        await client.query(
          "DELETE FROM measurements WHERE user_id = $1 AND NOT (id = ANY($2::text[]))",
          [userId, keepMeasIds],
        );
      } else {
        await client.query("DELETE FROM measurements WHERE user_id = $1", [userId]);
      }
      for (const b of snapshot.measurements) {
        await client.query(
          `INSERT INTO measurements (id, user_id, measured_on, weight_kg, height_cm, notes)
           VALUES ($1,$2,$3,$4,$5,$6)
           ON CONFLICT (id) DO UPDATE SET
             measured_on = EXCLUDED.measured_on,
             weight_kg = EXCLUDED.weight_kg,
             height_cm = EXCLUDED.height_cm
           WHERE measurements.user_id = $2`,
          [
            b.id,
            userId,
            b.date || TODAY,
            Number(b.weight),
            Number(b.height),
            b.notes || "",
          ],
        );
      }
    }

    if (Array.isArray(snapshot.activity)) {
      for (const n of snapshot.activity.slice(0, 60)) {
        await client.query(
          `INSERT INTO notifications (id, user_id, category, title, detail, time_label, path, read)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
           ON CONFLICT (id) DO UPDATE SET read = EXCLUDED.read
           WHERE notifications.user_id = $2`,
          [
            n.id,
            userId,
            n.category || "Activity",
            n.title,
            n.detail || "",
            n.time || "Just now",
            n.path || null,
            Boolean(n.read),
          ],
        );
      }
    }

    await evaluateAchievements(client, userId);
  });
}
