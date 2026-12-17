import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter, Route, Routes } from "react-router-dom";

const mockStore = {
  data: {
    goals: [
      {
        id: "g-1",
        title: "Run a Half Marathon",
        description: "Build steady endurance through spring.",
        category: "Health",
        date: "2026-12-28",
        status: "In progress",
        favorite: true,
        project: "p-1",
        milestones: [
          { id: "m-1", title: "Complete 10K run", done: true },
          { id: "m-2", title: "Register for race day", done: false },
        ],
        memory: "",
        archived: false,
      },
      {
        id: "g-2",
        title: "Launch Personal Portfolio",
        description: "Ship Folio-inspired showcase.",
        category: "Career",
        date: "2026-11-15",
        status: "Completed",
        favorite: false,
        project: "",
        milestones: [{ id: "m-3", title: "Publish live site", done: true }],
        memory: "Shipping v1 felt calm and intentional.",
        archived: false,
      },
    ],
    projects: [
      {
        id: "p-1",
        title: "Endurance Block",
        color: "#108A6E",
        columns: [
          { id: "todo", title: "To Do", done: false },
          { id: "done", title: "Done", done: true },
        ],
      },
    ],
    tasks: [
      {
        id: "t-1",
        title: "Long tempo run",
        projectId: "p-1",
        status: "Completed",
        major: true,
      },
    ],
    sessions: [{ id: "s-1", date: "2026-12-10" }],
    meals: [],
    files: [],
    profile: { name: "Jon", badge: "First Dream Realized" },
    settings: {},
  },
  add: vi.fn(),
  update: vi.fn(),
  commit: vi.fn(),
  notify: vi.fn(),
  setAssistant: vi.fn(),
};

vi.mock("../src/components/Store", () => ({
  useStore: () => mockStore,
}));

const { default: Goals } = await import("../src/components/Goals");

describe("Goals Redesign — SSR Render Smoke Tests", () => {
  it("renders /goals/all-goals with Gallery cards, linked project bridge, and next milestone", () => {
    const html = renderToStaticMarkup(
      <MemoryRouter initialEntries={["/goals/all-goals"]}>
        <Routes>
          <Route path="/goals/:view" element={<Goals />} />
        </Routes>
      </MemoryRouter>,
    );
    expect(html).toContain("All Goals");
    expect(html).toContain("Run a Half Marathon");
    expect(html).toContain("Register for race day");
    expect(html).toContain("Endurance Block");
  });

  it("renders /goals/all-goals?view=roadmap without throwing", () => {
    const html = renderToStaticMarkup(
      <MemoryRouter initialEntries={["/goals/all-goals?view=roadmap"]}>
        <Routes>
          <Route path="/goals/:view" element={<Goals />} />
        </Routes>
      </MemoryRouter>,
    );
    expect(html).toContain("Register for race day");
    expect(html).toContain("This month");
  });

  it("renders /goals/achievements with cross-app awards and completed memories gallery", () => {
    const html = renderToStaticMarkup(
      <MemoryRouter initialEntries={["/goals/achievements"]}>
        <Routes>
          <Route path="/goals/:view" element={<Goals />} />
        </Routes>
      </MemoryRouter>,
    );
    expect(html).toContain("Achievements");
    expect(html).toContain("First Dream Realized");
    expect(html).toContain("Board Builder");
    expect(html).toContain("Completed Goals &amp; Memories");
    expect(html).toContain("Shipping v1 felt calm and intentional.");
  });
});
