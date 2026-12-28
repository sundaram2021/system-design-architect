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
    return JSON.stringify({ rows: JSON.parse(content).components.map(({ id }) => [id]) });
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
  if (content.includes("Prior architecture:") && content.includes("low level technologies")) {
    if (!content.includes("compact format"))
      throw new Error("Missing technology edit instructions");
    const invalid =
      content.includes("invalid-tech") && !content.includes("Use only existing component IDs");
    return JSON.stringify({
      type: "technologies",
      data: {
        summary: "Use net/http for requests and pgx for database calls.",
        updates: [{ id: invalid ? "missing" : "api", technologies: ["Go", "net/http", "pgx"] }],
      },
    });
  }
  if (content.includes("Prior architecture:") && content.includes("title only")) {
    const previous = JSON.parse(content.split("Prior architecture: ")[1].split("\n")[0]);
    if (!content.includes("proposed diagram was unchanged") || !content.includes("Switch to MySQL"))
      return JSON.stringify({
        type: "plan",
        keepDiagram: content.includes("rename only"),
        data: { ...previous, title: "Orders" },
      });
  }
  if (content.includes("Prior architecture:") && content.includes("Switch to MySQL")) {
    const cache = content.includes("Add Redis");
    return JSON.stringify({
      type: "plan",
      data: {
        title: "Order service",
        summary: cache ? "Read through a cache." : "Store orders in MySQL.",
        components: [
          { ...components[0], connections: [cache ? "cache" : "db"] },
          ...(cache
            ? [
                {
                  id: "cache",
                  name: "Order cache",
                  description: "Caches reads",
                  type: "cache",
                  technologies: ["Redis"],
                  connections: ["db"],
                },
              ]
            : []),
          { ...components[1], technologies: ["MySQL"] },
        ],
        dataFlow: cache
          ? [
              { from: "api", to: "cache", description: "Read cached orders" },
              { from: "cache", to: "db", description: "Cache miss" },
            ]
          : [{ from: "api", to: "db", description: "Read orders" }],
      },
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
