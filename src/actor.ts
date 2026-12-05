import { createHash, timingSafeEqual } from "node:crypto";
import { z } from "zod";

const issuer = "project-agent";
const authenticator = "project-key";
const userId = z.string().regex(/^[a-z0-9][a-z0-9_-]{0,62}$/);
const userKeys = z.record(userId, z.string().regex(/^[a-f0-9]{64}$/));
const bearerToken = /^Bearer (pma_[A-Za-z0-9_-]{43})$/i;

function configuredKeys() {
  try {
    const result = userKeys.safeParse(JSON.parse(process.env.PROJECT_AGENT_USERS ?? "{}"));
    return result.success ? result.data : {};
  } catch {
    return {};
  }
}

export function authorizeProjectRequest(request: Request) {
  const match = bearerToken.exec(request.headers.get("authorization") ?? "");
  if (!match) return null;

  const digest = createHash("sha256").update(match[1]).digest();
  for (const [principalId, keyHash] of Object.entries(configuredKeys())) {
    if (timingSafeEqual(digest, Buffer.from(keyHash, "hex"))) {
      return { principalId, principalType: "user" as const, issuer, authenticator, attributes: {} };
    }
  }
  return null;
}

type ActorContext = {
  session: {
    auth: {
      current: Readonly<{
        principalId: string;
        principalType: string;
        issuer?: string;
        authenticator: string;
      }> | null;
    };
  };
};

export class ActorAuthorizationError extends Error {
  constructor() {
    super("Sign in with an active project agent key to manage projects.");
    this.name = "ActorAuthorizationError";
  }
}

export function requireActor({ session }: ActorContext) {
  const actor = session.auth.current;
  if (
    actor?.principalType !== "user" ||
    actor.issuer !== issuer ||
    actor.authenticator !== authenticator ||
    !Object.hasOwn(configuredKeys(), actor.principalId)
  ) {
    throw new ActorAuthorizationError();
  }
  return { id: actor.principalId };
}
