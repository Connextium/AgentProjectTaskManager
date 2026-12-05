import { defineTool } from "eve/tools";
import { z } from "zod";
import { projectDescription, projectForCaller, projectName, runProjectTool } from "../lib/project-tools.js";
import { createProject } from "../../src/project-store.js";

export default defineTool({
  description: "Create a project owned by the signed-in user, initially in planned status.",
  inputSchema: z.strictObject({
    name: projectName,
    description: projectDescription.optional(),
  }),
  execute(input, context) {
    return runProjectTool(context, async (actor) => {
      const project = await createProject(actor, {
        ...input,
        idempotencyKey: `${context.session.id}:${context.callId}`,
      });
      return projectForCaller(project, actor);
    });
  },
});
