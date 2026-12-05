import { defineTool } from "eve/tools";
import { z } from "zod";
import { projectForCaller, projectId, runProjectTool } from "../lib/project-tools.js";
import { getProject } from "../../src/project-store.js";

export default defineTool({
  description: "Get a visible project by its ID, including its description, status, and ownership.",
  inputSchema: z.strictObject({ projectId }),
  execute(input, context) {
    return runProjectTool(context, async (actor) => {
      const project = await getProject(actor, input);
      return projectForCaller(project, actor);
    });
  },
});
