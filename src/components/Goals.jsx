import { useParams, useSearchParams } from "react-router-dom";
import GoalsHub from "./goals/GoalsHub";
import AchievementsView from "./goals/AchievementsView";

function resolveStageParam(param) {
  const value = String(param || "").toLowerCase();
  if (value === "someday" || value === "planned") return "Someday";
  if (value === "in-progress") return "In Progress";
  if (value === "achieved" || value === "completed") return "Achieved";
  if (value === "favorites") return "Favorites";
  return "All";
}

function resolveViewParam(param) {
  const value = String(param || "").toLowerCase();
  if (value === "list") return "List";
  if (value === "roadmap" || value === "milestones") return "Roadmap";
  return "Gallery";
}

export default function Goals() {
  const { view } = useParams();
  const [searchParams] = useSearchParams();

  if (view === "achievements") {
    return <AchievementsView />;
  }

  const stageParam = searchParams.get("stage");
  const viewParam = searchParams.get("view");
  const goalParam = searchParams.get("goal") || null;

  const initialStage = resolveStageParam(stageParam);
  const initialView = resolveViewParam(viewParam);
  const routeKey = `${stageParam || ""}|${viewParam || ""}|${goalParam || ""}`;

  return (
    <GoalsHub
      key={routeKey}
      initialStage={initialStage}
      initialView={initialView}
      initialGoalId={goalParam}
    />
  );
}
