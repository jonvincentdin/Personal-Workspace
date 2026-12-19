import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter, Route, Routes } from "react-router-dom";

const mockStore = {
  data: {
    tasks: [
      {
        id: "t-personal",
        title: "Buy groceries",
        status: "To do",
        priority: "Medium",
        date: "2026-12-16",
        time: "",
        duration: 30,
        projectId: null,
        project: "Personal",
        columnId: "",
        checklist: [],
      },
      {
        id: "t-1",
        title: "Review sprint plan",
        status: "To do",
        priority: "High",
        date: "2026-12-16",
        time: "10:00",
        duration: 45,
        projectId: "p-1",
        project: "Folio Launch",
        columnId: "todo",
        checklist: [{ id: "s1", text: "Check mobile", done: false }],
      },
    ],
    projects: [
      {
        id: "p-1",
        title: "Folio Launch",
        description: "Ship redesigned Plan studio",
        color: "#007AFF",
        columns: [
          { id: "todo", title: "To Do", done: false },
          { id: "doing", title: "Doing", done: false },
          { id: "done", title: "Done", done: true },
        ],
        targetDate: "2026-12-20",
      },
    ],
    goals: [],
    files: [],
    settings: {},
  },
  commit: vi.fn(),
  update: vi.fn(),
  notify: vi.fn(),
};

vi.mock("../src/components/Store", () => ({
  useStore: () => mockStore,
}));

const { default: Plan } = await import("../src/components/Plan");

describe("Plan Redesign — SSR Render Smoke Tests", () => {
  it("renders /plan/today without throwing", () => {
    const html = renderToStaticMarkup(
      <MemoryRouter initialEntries={["/plan/today"]}>
        <Routes>
          <Route path="/plan/:view" element={<Plan />} />
        </Routes>
      </MemoryRouter>,
    );
    expect(html).toContain("Today");
    expect(html).toContain("Timeline");
  });

  it("renders /plan/tasks with personal tasks only (excluding project Kanban cards)", () => {
    const html = renderToStaticMarkup(
      <MemoryRouter initialEntries={["/plan/tasks"]}>
        <Routes>
          <Route path="/plan/:view" element={<Plan />} />
        </Routes>
      </MemoryRouter>,
    );
    expect(html).toContain("Tasks");
    expect(html).toContain("Buy groceries");
    expect(html).not.toContain("Review sprint plan");
    expect(html).toContain("Completed");
  });

  it("renders /plan/projects Kanban workspace without throwing", () => {
    const html = renderToStaticMarkup(
      <MemoryRouter initialEntries={["/plan/projects"]}>
        <Routes>
          <Route path="/plan/:view" element={<Plan />} />
        </Routes>
      </MemoryRouter>,
    );
    expect(html).toContain("Folio Launch");
    expect(html).toContain("To Do");
    expect(html).toContain("Doing");
    expect(html).toContain("Done");
    expect(html).toContain("Review sprint plan");
  });
});
