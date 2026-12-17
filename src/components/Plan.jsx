import { useState } from "react";
import { Navigate, useParams } from "react-router-dom";
import { motion } from "motion/react";
import { FADE_FAST } from "../lib/motion";
import TodayHub from "./plan/TodayHub";
import TasksView, { TaskRow } from "./plan/TasksView";
import ProjectsKanban from "./plan/ProjectsKanban";
import { TaskDialog, TaskInspector } from "./plan/TaskInspector";

export { TaskDialog, TaskRow };

export default function Plan() {
  const { view } = useParams();
  const [selectedTaskId, setSelectedTaskId] = useState(null);
  const [dialogDraft, setDialogDraft] = useState(null);

  if (view === "calendar") {
    return <Navigate to="/plan/today" replace />;
  }
  if (view === "history") {
    return <Navigate to="/plan/tasks?view=completed" replace />;
  }
  if (view === "routines" || view === "automations") {
    return <Navigate to="/plan/tasks" replace />;
  }

  return (
    <motion.div
      className="pw-plan-root"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={FADE_FAST}
    >
      {view === "tasks" ? (
        <TasksView
          selectedTaskId={selectedTaskId}
          onSelectTask={setSelectedTaskId}
        />
      ) : view === "projects" ? (
        <ProjectsKanban
          selectedTaskId={selectedTaskId}
          onSelectTask={setSelectedTaskId}
        />
      ) : (
        <TodayHub
          selectedTaskId={selectedTaskId}
          onSelectTask={setSelectedTaskId}
          onNewTask={(defaults) => setDialogDraft(defaults || {})}
        />
      )}

      <TaskInspector
        taskId={selectedTaskId}
        onClose={() => setSelectedTaskId(null)}
      />

      {dialogDraft && (
        <TaskDialog
          date={dialogDraft.date || ""}
          time={dialogDraft.time || ""}
          projectId={dialogDraft.projectId || ""}
          columnId={dialogDraft.columnId || ""}
          onClose={() => setDialogDraft(null)}
        />
      )}
    </motion.div>
  );
}
