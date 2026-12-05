import postgres from "postgres";

export const PROJECT_STATUSES = ["planned", "active", "completed", "archived"] as const;
export const PARTICIPANT_STATUSES = ["pending", "approved"] as const;

export type ProjectStatus = (typeof PROJECT_STATUSES)[number];
export type ParticipantStatus = (typeof PARTICIPANT_STATUSES)[number];

/** The ID comes from authenticated application context. */
export type Actor = { id: string };

export type Project = {
  id: string;
  name: string;
  description: string;
  status: ProjectStatus;
  ownerId: string;
  createdAt: string;
  updatedAt: string;
};

export type Participant = {
  projectId: string;
  applicantId: string;
  status: ParticipantStatus;
  requestedAt: string;
  approvedAt: string | null;
};

type ProjectRow = Omit<Project, "createdAt" | "updatedAt"> & {
  createdAt: Date;
  updatedAt: Date;
};

type ParticipantRow = Omit<Participant, "requestedAt" | "approvedAt"> & {
  requestedAt: Date;
  approvedAt: Date | null;
};

export class ProjectStoreError extends Error {
  constructor(
    readonly code: "not_found" | "forbidden" | "invalid_state",
    message: string,
  ) {
    super(message);
    this.name = "ProjectStoreError";
  }
}

let pool: postgres.Sql | undefined;

function database() {
  if (pool) return pool;

  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is required to use project tools.");

  pool = postgres(url, {
    max: 4,
    idle_timeout: 20,
    connect_timeout: 10,
    prepare: false,
    transform: postgres.camel,
  });
  return pool;
}

function projectResult(row: ProjectRow): Project {
  return {
    ...row,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function participantResult(row: ParticipantRow): Participant {
  return {
    ...row,
    requestedAt: row.requestedAt.toISOString(),
    approvedAt: row.approvedAt?.toISOString() ?? null,
  };
}

function visibleProject(actor: Actor, project: ProjectRow | undefined): ProjectRow {
  if (!project || (project.status === "archived" && project.ownerId !== actor.id)) {
    throw new ProjectStoreError("not_found", "Project not found.");
  }
  return project;
}

function ownedProject(actor: Actor, project: ProjectRow | undefined): ProjectRow {
  const visible = visibleProject(actor, project);
  if (visible.ownerId !== actor.id) {
    throw new ProjectStoreError("forbidden", "Only the project owner can manage this project.");
  }
  return visible;
}

// Taking the project lock first serializes changes to its status and membership.
async function lockProject(sql: postgres.TransactionSql, projectId: string) {
  const [project] = await sql<ProjectRow[]>`
    select id, name, description, status, owner_id, created_at, updated_at
    from public.projects
    where id = ${projectId}
    for update
  `;
  return project;
}

export async function createProject(
  actor: Actor,
  input: { name: string; description?: string; idempotencyKey?: string },
): Promise<Project> {
  const sql = database();
  const key = input.idempotencyKey ?? null;
  const [created] = await sql<ProjectRow[]>`
    insert into public.projects (name, description, owner_id, creation_key)
    values (${input.name.trim()}, ${input.description ?? ""}, ${actor.id}, ${key})
    on conflict (owner_id, creation_key) do nothing
    returning id, name, description, status, owner_id, created_at, updated_at
  `;
  if (created) return projectResult(created);

  const [existing] = await sql<[ProjectRow]>`
    select id, name, description, status, owner_id, created_at, updated_at
    from public.projects
    where owner_id = ${actor.id} and creation_key = ${key}
  `;
  return projectResult(existing);
}

export async function listProjects(actor: Actor): Promise<Project[]> {
  const sql = database();
  const rows = await sql<ProjectRow[]>`
    select id, name, description, status, owner_id, created_at, updated_at
    from public.projects
    where status <> 'archived' or owner_id = ${actor.id}
    order by updated_at desc, id
  `;
  return rows.map(projectResult);
}

export async function getProject(actor: Actor, input: { projectId: string }): Promise<Project> {
  const sql = database();
  const [project] = await sql<ProjectRow[]>`
    select id, name, description, status, owner_id, created_at, updated_at
    from public.projects
    where id = ${input.projectId}
  `;
  return projectResult(visibleProject(actor, project));
}

export async function updateProject(
  actor: Actor,
  input: { projectId: string; name?: string; description?: string; status?: ProjectStatus },
): Promise<Project> {
  return database().begin(async (sql) => {
    const project = ownedProject(actor, await lockProject(sql, input.projectId));
    const name = input.name?.trim() ?? project.name;
    const description = input.description ?? project.description;
    const status = input.status ?? project.status;
    if (name === project.name && description === project.description && status === project.status) {
      return projectResult(project);
    }

    const [updated] = await sql<[ProjectRow]>`
      update public.projects
      set name = ${name}, description = ${description}, status = ${status},
          updated_at = statement_timestamp()
      where id = ${project.id}
      returning id, name, description, status, owner_id, created_at, updated_at
    `;
    return projectResult(updated);
  });
}

export async function requestParticipation(
  actor: Actor,
  input: { projectId: string },
): Promise<Participant> {
  return database().begin(async (sql) => {
    const project = visibleProject(actor, await lockProject(sql, input.projectId));
    if (project.ownerId === actor.id) {
      throw new ProjectStoreError("invalid_state", "You already own this project.");
    }

    const [existing] = await sql<ParticipantRow[]>`
      select project_id, applicant_id, status, requested_at, approved_at
      from public.project_participants
      where project_id = ${project.id} and applicant_id = ${actor.id}
    `;
    if (existing) return participantResult(existing);

    const [requested] = await sql<[ParticipantRow]>`
      insert into public.project_participants (project_id, applicant_id)
      values (${project.id}, ${actor.id})
      returning project_id, applicant_id, status, requested_at, approved_at
    `;
    return participantResult(requested);
  });
}

export async function listParticipants(
  actor: Actor,
  input: { projectId: string; status?: ParticipantStatus },
): Promise<Participant[]> {
  const sql = database();
  const [project] = await sql<ProjectRow[]>`
    select id, name, description, status, owner_id, created_at, updated_at
    from public.projects
    where id = ${input.projectId}
  `;
  const owned = ownedProject(actor, project);
  const rows = await sql<ParticipantRow[]>`
    select project_id, applicant_id, status, requested_at, approved_at
    from public.project_participants
    where project_id = ${owned.id}
    ${input.status ? sql`and status = ${input.status}` : sql``}
    order by requested_at, applicant_id
  `;
  return rows.map(participantResult);
}

export async function approveParticipant(
  actor: Actor,
  input: { projectId: string; applicantId: string },
): Promise<Participant> {
  return database().begin(async (sql) => {
    const project = ownedProject(actor, await lockProject(sql, input.projectId));
    const [participant] = await sql<ParticipantRow[]>`
      select project_id, applicant_id, status, requested_at, approved_at
      from public.project_participants
      where project_id = ${project.id} and applicant_id = ${input.applicantId}
    `;
    if (!participant) {
      throw new ProjectStoreError("not_found", "Participant application not found.");
    }
    if (participant.status === "approved") return participantResult(participant);
    if (project.status === "archived") {
      throw new ProjectStoreError("invalid_state", "Reopen the project before approving participants.");
    }

    const [approved] = await sql<[ParticipantRow]>`
      update public.project_participants
      set status = 'approved', approved_at = statement_timestamp()
      where project_id = ${project.id} and applicant_id = ${input.applicantId}
      returning project_id, applicant_id, status, requested_at, approved_at
    `;
    return participantResult(approved);
  });
}
