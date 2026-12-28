import { createHash } from "node:crypto";
import { EncryptJWT, jwtDecrypt } from "jose";
import { z } from "zod";
import { appId, serverSecret } from "../chatgpt/session";
import { checkpointLimit, type DesignRequest, type DiagramRequest } from "../schemas/workflow";

// Only validated, completed agent results may be reused. Never include an
// account ticket, credentials, incomplete model output or the raw conversation.
export type Step = <T>(name: string, schema: z.ZodType<T>, run: () => Promise<T>) => Promise<T>;
export const runStep: Step = async (_, schema, run) => schema.parse(await run());
const Results = z.record(z.string(), z.unknown());

export async function resumableSteps(
  request: DesignRequest | DiagramRequest,
  publish: (checkpoint: string) => void,
): Promise<Step> {
  // This runs after designModel authenticates the browser and checks the model.
  // Renewal rotates the ticket but keeps the same login id. A different login,
  // conversation, approval or model must never inherit these results.
  const { selection, checkpoint, ...input } = request;
  // A resumed request carries the same inputs with a smaller remaining budget.
  delete input.retriesUsed;
  const key = createHash("sha256")
    .update("workflow:v1:" + serverSecret())
    .digest();
  const audience = createHash("sha256")
    .update(JSON.stringify([selection.ticket.slice(0, 43), selection.model, input]))
    .digest("base64url");
  let results: Record<string, unknown> = {};
  if (checkpoint) {
    try {
      const { payload } = await jwtDecrypt(checkpoint, key, {
        issuer: appId,
        audience,
        keyManagementAlgorithms: ["dir"],
        contentEncryptionAlgorithms: ["A256GCM"],
      });
      results = Results.parse(payload.results);
    } catch {
      // An expired checkpoint or a model change just starts a fresh run.
    }
  }

  let revision = 0;
  return async (name, schema, run) => {
    if (Object.hasOwn(results, name)) return schema.parse(results[name]);
    const result = await runStep(name, schema, run);
    results[name] = result;
    // Parallel researchers may finish while an earlier snapshot is sealing.
    const current = ++revision;
    const token = await new EncryptJWT({ results: { ...results } })
      .setProtectedHeader({ alg: "dir", enc: "A256GCM" })
      .setIssuer(appId)
      .setAudience(audience)
      .setExpirationTime("30m")
      .encrypt(key);
    if (revision === current && token.length <= checkpointLimit) publish(token);
    return result;
  };
}
