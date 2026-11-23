const now = new Date();
export const TODAY = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
export const uid = () => crypto.randomUUID();
export const navigation = {
  plan: ["Calendar", "Tasks", "Projects", "Routines", "Automations", "History"],
  goals: [
    "Bucket List",
    "In Progress",
    "Milestones",
    "Completed",
    "Achievements",
  ],
  workspace: [
    "All Documents",
    "Recent Documents",
    "Open Documents",
    "App Drive",
    "Google Drive",
    "Trash",
  ],
  lifestyle: [
    "Overview",
    "Workouts",
    "Workout Presets",
    "Nutrition",
    "Measurements",
    "Streaks",
  ],
  inbox: [
    "All Inboxes",
    "Gmail Account 1",
    "Gmail Account 2",
    "Unread",
    "Attachments",
  ],
};
export const slug = (text) => text.toLowerCase().replaceAll(" ", "-");
export const route = (space, view) =>
  `/${space}/${slug(view || navigation[space][0])}`;
export const formats = [
  {
    type: "note",
    label: "Personal Note",
    detail: "Rich text, checklists and images",
    ext: ".note",
  },
  {
    type: "docx",
    label: "Word Document",
    detail: "A paged document with layout tools",
    ext: ".docx",
  },
  {
    type: "xlsx",
    label: "Excel Workbook",
    detail: "Cells, basic formulas and sheets",
    ext: ".xlsx",
  },
  {
    type: "txt",
    label: "Plain Text",
    detail: "Just your words, without formatting",
    ext: ".txt",
  },
  {
    type: "md",
    label: "Markdown",
    detail: "Source and rendered preview",
    ext: ".md",
  },
  {
    type: "csv",
    label: "CSV / TSV Table",
    detail: "A simple, portable data table",
    ext: ".csv",
  },
  {
    type: "json",
    label: "JSON / Code",
    detail: "Source editing and JSON validation",
    ext: ".json",
  },
];
export const initialData = {
  tasks: [],
  goals: [],
  projects: [],
  routines: [],
  instances: [],
  automations: [],
  runs: [],
  files: [],
  folders: ["Personal", "Projects", "Travel"],
  presets: [],
  sessions: [],
  meals: [],
  measurements: [],
  activity: [],
  profile: {
    name: "Jon Vincent Din",
    email: "jonvincent.din@gmail.com",
    bio: "Making room for what matters.",
    timezone: "Asia/Manila",
    theme: "light",
    quiet: false,
  },
  settings: {
    syncEnabled: true,
    mode: "Automatic",
    scheduled: true,
    interval: 10,
    afterAction: true,
    reconnect: true,
    offline: false,
    permission: "Not requested",
    quietHours: "22:00–07:00",
    vibration: false,
    trainingDays: ["Mon", "Wed", "Fri"],
    measurementDay: 19,
    mutedNotifications: {
      neonSync: true,
      toasts: false,
      celebrations: false,
      urgentReminders: false,
      bmiReminders: false,
      trainingReminders: false,
      systemAlerts: false,
    },
  },
  connections: { drive: false, notion: false, gmail1: false, gmail2: false },
  driveAccounts: [],
};
export const emails = [];
