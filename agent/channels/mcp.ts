import { mcpChannel } from "eve/channels/mcp";
import { authorizeProjectRequest } from "../../src/actor.js";

export default mcpChannel({
  auth: authorizeProjectRequest,
  agent: false,
  tools: true,
});
