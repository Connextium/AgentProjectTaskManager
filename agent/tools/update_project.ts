import { defineTool } from "eve/tools";
import { z } from "zod";
import {
  projectDescription,
  projectForCaller,
  projectId,
  projectName,
  runProjectTool,
} from "../lib/project-tools.js";
import { PROJECT_STATUSES, updateProject } from "../../src/project-store.js";

export default defineTool({
  description: "Change the name, description, or status of a project the signed-in user owns.",
  inputSchema: z.strictObject({
    projectId,
    name: projectName.optional(),
    description: projectDescription.optional(),
    status: z.enum(PROJECT_STATUSES).optional(),
  }).refine(
    ({ name, description, status }) => (
      name !== undefined || description !== undefined || status !== undefined
    ),
    "Include a name, description, or status to update.",
  ),
  execute(input, context) {
    return runProjectTool(context, async (actor) => {
      const project = await updateProject(actor, input);
      return projectForCaller(project, actor);
    });
  },
});
