import { defineTool } from "eve/tools";
import { always } from "eve/tools/approval";
import { z } from "zod";
import { applicantId, projectId, runProjectTool } from "../lib/project-tools.js";
import { approveParticipant } from "../../src/project-store.js";

export default defineTool({
  description: "Approve a pending application for a project the signed-in user owns. Open a chat conversation so the owner can confirm the approval.",
  inputSchema: z.strictObject({ projectId, applicantId }),
  approval: {
    request: always(),
    prompt: ({ input }) => `Approve applicant ${input.applicantId} for project ${input.projectId}?`,
  },
  execute(input, context) {
    return runProjectTool(context, (actor) => approveParticipant(actor, input));
  },
});
