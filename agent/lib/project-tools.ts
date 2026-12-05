import { z } from "zod";
import { requireActor } from "../../src/actor.js";
import { ProjectStoreError, type Actor, type Project } from "../../src/project-store.js";

export const projectId = z.uuid().describe("The project ID returned by a project tool.");
export const projectName = z.string().trim().min(1).max(120);
export const projectDescription = z.string().trim().max(2000);
export const applicantId = z.string().trim().min(1).max(255)
  .describe("The applicant ID returned when listing applications for this project.");

export function projectForCaller(project: Project, actor: Actor) {
  const { ownerId, ...details } = project;
  return { ...details, isOwner: ownerId === actor.id };
}

export async function runProjectTool<Result>(
  context: Parameters<typeof requireActor>[0],
  execute: (actor: Actor) => Promise<Result>,
): Promise<Result> {
  const actor = requireActor(context);
  try {
    return await execute(actor);
  } catch (error) {
    if (error instanceof ProjectStoreError) throw error;
    throw new Error("The project database operation failed. Try again later.");
  }
}
