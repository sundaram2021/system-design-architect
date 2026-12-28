const components = [
  {
    id: "api",
    name: "API",
    type: "backend",
    technologies: ["Go"],
    description: "Serves requests",
    connections: ["db"],
  },
  {
    id: "db",
    name: "Storage",
    type: "database",
    technologies: ["Postgres"],
    description: "Stores records",
    connections: [],
  },
];
export function answer({ instructions, input }) {
  const content = input[0].content;
  if (content.includes("invalid-question"))
    return JSON.stringify({
      type: "question",
      data: { id: "x", question: "", options: [], allowCustom: false },
    });
  if (content.includes("invalid-research") && instructions.includes("Research Analyst"))
    return JSON.stringify({ summary: "Use SQL.", recommendation: 42 });
  if (content.includes("invalid-review") && instructions.includes("Principal Architect"))
    return JSON.stringify({ status: "approved", feedback: " " });
  if (content.includes("invalid-layout") && instructions.includes("visual diagram generator"))
    return JSON.stringify({ rows: [["api", "api"]] });
  if (content.includes("invalid-final") && instructions.includes("final architecture orchestrator"))
    return JSON.stringify({ rows: [["api", "api"]], summary: "Incomplete" });
  if (instructions.includes("Research Analyst"))
    return JSON.stringify({ summary: "Use SQL.", recommendation: "Postgres." });
  if (
    instructions.includes("Principal Architect") &&
    (input[0].content.includes("test-repeat") ||
      (input[0].content.includes("test-revision") && !input[0].content.includes("Revised service")))
  ) {
    return JSON.stringify({
      status: "changes_requested",
      title: "Fix design",
      feedback: "Revise the service.",
    });
  }
  if (instructions.includes("Principal Architect"))
    return JSON.stringify({
      status: "approved",
      title: "Design reviewed",
      feedback: "Flow is complete.",
    });
  if (instructions.includes("visual diagram generator"))
    return JSON.stringify({ rows: [["api"], ["db"]] });
  if (instructions.includes("final architecture orchestrator")) {
    const report = JSON.parse(input[0].content);
    if (content.includes("invalid-layout")) {
      if (report.proposedRows !== null)
        throw new Error("Malformed layout reached the orchestrator");
      return JSON.stringify({ rows: [["api"], ["db"]], summary: "Reconstructed from plan." });
    }
    if (report.review !== "Flow is complete." || report.proposedRows[0][0] !== "api")
      throw new Error("Missing specialist reports");
    return JSON.stringify({
      rows: report.proposedRows,
      summary: "The API stores records in Postgres.",
    });
  }
  if (content.includes("RESEARCH DATA") || content.includes("simple-service"))
    return JSON.stringify({
      type: "plan",
      data: {
        title: input[0].content.includes("VALIDATOR FEEDBACK") ? "Revised service" : "Test service",
        summary: "A small API with storage.",
        components,
        dataFlow: [{ from: "api", to: "db", description: "Read records" }],
      },
    });
  if (input[0].content.includes("Architect asked:"))
    return JSON.stringify({
      type: "research_needed",
      data: {
        context: "Service",
        queries: [
          {
            query: content.includes("invalid-research")
              ? "invalid-research"
              : content.includes("invalid-search")
                ? "invalid-search"
                : "SQL storage",
            purpose: "storage",
          },
        ],
      },
    });
  return JSON.stringify({
    type: "question",
    data: {
      id: "question",
      question: "What should it store?",
      options: [{ id: "one", label: "Records" }],
      allowCustom: true,
    },
  });
}
