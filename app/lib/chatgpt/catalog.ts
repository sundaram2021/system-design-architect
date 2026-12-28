import { PlanError } from "./session";

import { ModelChoiceSchema, type Choice } from "../schemas/workflow";

// Normalize each of the catalog formats the SDK accepts before it drops visibility
// and display labels. Unknown model names remain valid without a code change.
export function visibleModels(payload: unknown, lowEffortModels: Set<string>): Choice[] {
  const source = payload as Record<string, unknown> | null;
  const lists = Array.isArray(payload)
    ? [payload]
    : [source?.models, source?.data, source?.items, source?.available_models].filter(Array.isArray);
  if (!lists.length)
    throw new PlanError("The model list was incomplete. Refresh to try again.", 502);

  const catalog = new Map<string, Choice>();
  let valid = false;
  for (const list of lists) {
    for (const item of list) {
      const id =
        typeof item === "string" ? item : (item?.slug ?? item?.id ?? item?.model ?? item?.name);
      if (typeof id !== "string" || !id.trim()) continue;
      valid = true;
      const slug = id.trim();
      if (
        catalog.has(slug) ||
        (item.visibility && item.visibility !== "list") ||
        item.hidden === true ||
        item.available === false
      )
        continue;
      const levels: unknown = item.supported_reasoning_levels;
      if (
        Array.isArray(levels) &&
        levels.some((level) => level === "low" || level?.effort === "low")
      )
        lowEffortModels.add(slug);
      const label = item.display_name ?? item.displayName;
      catalog.set(slug, {
        slug,
        display_name: (typeof label === "string" && label.trim()) || slug,
      });
    }
  }
  if (!valid && lists.some((list) => list.length))
    throw new PlanError("The model list was incomplete. Refresh to try again.", 502);
  return ModelChoiceSchema.array().parse([...catalog.values()]);
}
