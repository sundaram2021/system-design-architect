import { finishDesign } from "@/app/lib/agents/design-turn";
import { PlanSchema } from "@/app/lib/schemas/message";
import { designModel, failure } from "@/app/lib/services/ai-service";

export async function POST(request: Request) {
  try {
    const { selection, plan, review } = await request.json();
    const generate = await designModel(selection, request.signal);
    const parsed = PlanSchema.safeParse(plan);
    if (!parsed.success || typeof review !== "string" || !review) {
      return Response.json({ error: "A plan is required." }, { status: 400 });
    }
    return Response.json(await finishDesign(generate, parsed.data, review.slice(0, 4000)), {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    return failure(error);
  }
}
