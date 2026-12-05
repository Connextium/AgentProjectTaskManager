import { defineTool } from "eve/tools";
import { z } from "zod";
import { projectForCaller, runProjectTool } from "../lib/project-tools.js";
import { listProjects } from "../../src/project-store.js";

export default defineTool({
  description: "List projects visible to the signed-in user, with their IDs, statuses, and ownership.",
  inputSchema: z.strictObject({}),
  execute(_input, context) {
    return runProjectTool(context, async (actor) => {
      const projects = await listProjects(actor);
      return projects.map((project) => projectForCaller(project, actor));
    });
  },
});
