import { createHash, randomBytes } from "node:crypto";

const id = process.argv[2];
if (!id || !/^[a-z0-9][a-z0-9_-]{0,62}$/.test(id)) {
  console.error("Usage: npm run key:new -- <user-id> (lowercase letters, digits, underscores and hyphens)");
  process.exit(1);
}

const token = `pma_${randomBytes(32).toString("base64url")}`;
const digest = createHash("sha256").update(token).digest("hex");
console.log(`Personal key for ${id}: ${token}`);
console.log(`Add this entry to PROJECT_AGENT_USERS: ${JSON.stringify({ [id]: digest })}`);
