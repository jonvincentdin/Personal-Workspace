import path from "node:path";
import { fileURLToPath } from "node:url";
import { getPool } from "./pool.js";
import { hashSecret } from "../server/crypto.js";
import { initialData } from "../src/data/fixtures.js";

export async function seedUserWorkspace(client, userId, fixture = initialData) {
  await client.query(
    `INSERT INTO user_settings (
      user_id, sync_enabled, sync_mode, scheduled_sync, sync_interval_minutes,
      sync_after_action, sync_on_reconnect, offline_mode, notification_permission,
      quiet_hours, vibration, training_days, measurement_day, auto_lock
    ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)
    ON CONFLICT (user_id) DO NOTHING`,
    [
      userId,
      fixture.settings.syncEnabled,
      fixture.settings.mode,
      fixture.settings.scheduled,
      fixture.settings.interval,
      fixture.settings.afterAction,
      fixture.settings.reconnect,
      fixture.settings.offline,
      fixture.settings.permission,
      fixture.settings.quietHours,
      fixture.settings.vibration,
      JSON.stringify(fixture.settings.trainingDays || ["Mon", "Wed", "Fri"]),
      fixture.settings.measurementDay || 19,
      fixture.settings.autoLock || "Off",
    ],
  );

  for (const folderName of fixture.folders || ["Personal", "Projects", "Travel"]) {
    await client.query(
      `INSERT INTO folders (id, user_id, name, source)
       VALUES ($1, $2, $3, 'app')
       ON CONFLICT (user_id, name) DO NOTHING`,
      [`${userId}-folder-${folderName.toLowerCase()}`, userId, folderName],
    );
  }
}

export async function runSeed() {
  const pool = getPool(true);
  const client = await pool.connect();
  try {
    await client.query("BEGIN");

    // Reset only isolated test accounts; NEVER delete or overwrite the real owner ('user-jon') or their permanent PIN in app_locks
    for (const table of [
      "app_locks",
      "tasks",
      "goals",
      "projects",
      "routine_templates",
      "routine_runs",
      "automation_rules",
      "automation_runs",
      "files",
      "workout_presets",
      "workout_sessions",
      "nutrition_entries",
      "measurements",
      "notifications",
      "user_achievements",
    ]) {
      await client.query(
        `DELETE FROM ${table} WHERE user_id IN ('user-test-a', 'user-test-b', 'user-alex')`,
      );
    }

    // Seed achievement definitions (rule catalog, not sample user data)
    const achievements = [
      [
        "ach-first-dream",
        "First Dream Realized",
        "Complete one bucket-list goal.",
        "Bronze",
        1,
        "/goals/completed",
      ],
      [
        "ach-big-task",
        "Big Task Complete",
        "Complete a task marked as a major milestone.",
        "Bronze",
        1,
        "/plan/history",
      ],
      [
        "ach-project-finisher",
        "Project Finisher",
        "Complete every required step in a project.",
        "Silver",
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
    ];
    for (const [id, title, cond, tier, target, src] of achievements) {
      await client.query(
        `INSERT INTO achievement_definitions (id, title, condition_text, tier, target_value, source_path)
         VALUES ($1,$2,$3,$4,$5,$6)
         ON CONFLICT (id) DO UPDATE SET title = EXCLUDED.title, condition_text = EXCLUDED.condition_text`,
        [id, title, cond, tier, target, src],
      );
    }

    const jonPass = hashSecret("personal-space-2026");
    await client.query(
      `INSERT INTO users (id, email, display_name, bio, password_hash, timezone, theme, quiet_mode, email_verified_at)
       VALUES ('user-jon', 'jonvincent.din@gmail.com', 'Jon Vincent Din', 'Making room for what matters.', $1, 'Asia/Manila', 'light', FALSE, NOW())
       ON CONFLICT (id) DO UPDATE SET email = EXCLUDED.email, display_name = EXCLUDED.display_name`,
      [jonPass],
    );
    await seedUserWorkspace(client, "user-jon", initialData);

    const alexPass = hashSecret("alex-pass-2026");
    await client.query(
      `INSERT INTO users (id, email, display_name, bio, password_hash, timezone, theme, quiet_mode, email_verified_at)
       VALUES ('user-alex', 'alex@example.com', 'Alex Rivera', 'Isolated second account for security verification.', $1, 'Asia/Manila', 'light', FALSE, NOW())
       ON CONFLICT (id) DO NOTHING`,
      [alexPass],
    );
    await seedUserWorkspace(client, "user-alex", initialData);

    const testAPass = hashSecret("personal-space-2026");
    await client.query(
      `INSERT INTO users (id, email, display_name, bio, password_hash, timezone, theme, quiet_mode, email_verified_at)
       VALUES ('user-test-a', 'test-a@example.com', 'Test Owner A', 'Isolated test user A.', $1, 'Asia/Manila', 'light', FALSE, NOW())
       ON CONFLICT (id) DO UPDATE SET email = EXCLUDED.email, password_hash = EXCLUDED.password_hash`,
      [testAPass],
    );
    await seedUserWorkspace(client, "user-test-a", initialData);

    await client.query("COMMIT");
    return {
      usersSeeded: ["jonvincent.din@gmail.com", "test-a@example.com", "alex@example.com"],
      sampleDataRemoved: true,
    };
  } catch (err) {
    await client.query("ROLLBACK").catch(() => {});
    throw err;
  } finally {
    client.release();
    await pool.end();
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  runSeed()
    .then((res) => {
      console.log(`Database initialized without sample data (${res.usersSeeded.join(", ")})`);
      process.exit(0);
    })
    .catch((err) => {
      console.error("Seed failed:", err.message);
      process.exit(1);
    });
}
