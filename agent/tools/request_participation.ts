import { defineTool } from "eve/tools";
import { z } from "zod";
import { projectId, runProjectTool } from "../lib/project-tools.js";
import { requestParticipation } from "../../src/project-store.js";

export default defineTool({
  description: "Request to join a project as the signed-in user. Return the current request status.",
  inputSchema: z.strictObject({ projectId }),
  execute(input, context) {
    return runProjectTool(context, (actor) => requestParticipation(actor, input));
  },
});
