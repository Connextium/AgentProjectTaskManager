import { defineTool } from "eve/tools";
import { z } from "zod";
import { projectId, runProjectTool } from "../lib/project-tools.js";
import { listParticipants, PARTICIPANT_STATUSES } from "../../src/project-store.js";

export default defineTool({
  description: "List participation requests for a project the signed-in user owns. Filter by pending or approved status.",
  inputSchema: z.strictObject({
    projectId,
    status: z.enum(PARTICIPANT_STATUSES).optional(),
  }),
  execute(input, context) {
    return runProjectTool(context, (actor) => listParticipants(actor, input));
  },
});
