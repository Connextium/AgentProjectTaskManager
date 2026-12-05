import { randomUUID } from "node:crypto";
import { createInterface } from "node:readline";
import { stripVTControlCharacters } from "node:util";

const token = process.env.PROJECT_AGENT_TOKEN;
if (!token) {
  console.error("Set PROJECT_AGENT_TOKEN to your personal key before starting chat.");
  process.exit(1);
}

let server;
try {
  server = new URL(process.env.PROJECT_AGENT_URL ?? "http://127.0.0.1:2000");
  const loopback = ["localhost", "127.0.0.1", "[::1]"].includes(server.hostname);
  if (server.protocol !== "https:" && !(server.protocol === "http:" && loopback)) {
    throw new Error("HTTPS is required for remote chat.");
  }
} catch {
  console.error("Set PROJECT_AGENT_URL to a valid HTTPS URL or a local HTTP URL.");
  process.exit(1);
}

let conversationId = randomUUID();
const terminal = createInterface({ input: process.stdin, output: process.stdout });
const lines = terminal[Symbol.asyncIterator]();

async function readLine(prompt) {
  process.stdout.write(prompt);
  const line = await lines.next();
  return line.done ? null : line.value.trim();
}

async function post(action, body) {
  const endpoint = new URL(`/eve/v1/projects/${conversationId}/${action}`, server);
  const response = await fetch(endpoint, {
    method: "POST",
    redirect: "error",
    headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  const result = await response.json().catch(() => null);
  if (!response.ok || !result) {
    throw new Error(result?.error ?? `Agent request failed (HTTP ${response.status}).`);
  }
  return result;
}

async function displayTurn(result) {
  while (true) {
    if (result.reply) console.log(`\nAgent\n${stripVTControlCharacters(result.reply)}\n`);
    if (result.status === "failed") {
      throw new Error(result.error?.message ?? "The agent could not finish this turn.");
    }
    if (result.status !== "awaiting-input") return true;

    const interaction = result.interactions.find((item) => item.status === "open");
    const options = interaction?.request.options;
    if (!options?.length) {
      throw new Error("This conversation needs an unsupported response. Use /new to start another conversation.");
    }

    console.log(stripVTControlCharacters(interaction.request.prompt));
    options.forEach((option, index) => console.log(`  ${index + 1}. ${stripVTControlCharacters(option.label)}`));

    let selected;
    while (!selected) {
      const answer = await readLine("Choose an option number, or type /exit: ");
      if (answer === null || answer === "/exit") return false;
      const index = Number(answer) - 1;
      if (Number.isInteger(index)) selected = options[index];
    }
    result = await post("respond", { interactionId: interaction.interactionId, optionId: selected.id });
  }
}

console.log("Project agent. Type /new for a fresh conversation or /exit to quit.");
try {
  while (true) {
    const message = await readLine("You: ");
    if (message === null || message === "/exit") break;
    if (!message) continue;
    if (message === "/new") {
      conversationId = randomUUID();
      continue;
    }
    try {
      if (!await displayTurn(await post("message", { message }))) break;
    } catch (error) {
      console.error(error.message);
    }
  }
} finally {
  terminal.close();
}
