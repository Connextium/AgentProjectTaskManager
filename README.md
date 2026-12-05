# Project agent

An eve agent for creating projects, updating their status, and reviewing participant applications. Project records and membership live in PostgreSQL.

Signed-in users can browse non-archived projects and request to join. The person who creates a project owns it and can update it, review applicants, and explicitly confirm an approval. The agent authenticates each person with a personal key and scopes each conversation to that account.

## Run locally

Use Node.js 26 and a PostgreSQL database. Install dependencies and create your local environment file.

```sh
npm ci
cp .env.example .env.local
npm run key:new -- alice
npm run key:new -- bob
```

Set these values in `.env.local`:

- `DATABASE_URL` is the connection string for your PostgreSQL database.
- `PROJECT_AGENT_USERS` is one JSON object containing the generated ID and hash pairs for Alice and Bob. Give each person only their own personal key. Keep IDs stable after use because project ownership and participation are tied to them.
- `AI_GATEWAY_API_KEY` authenticates local model requests if you use a Gateway key. A linked Vercel development environment can also provide Gateway authentication through OIDC.

Apply the schema and start the agent.

```sh
npm run db:migrate
npm run dev
```

In a second terminal, paste Alice’s personal key when `read` waits for input. Leave the server running.

```sh
read -rs PROJECT_AGENT_TOKEN
export PROJECT_AGENT_TOKEN
npm run chat
```

Try this workflow with a separate terminal for each person:

1. As Alice, ask “Create a project called Onboarding Pilot.”
2. As Bob, sign in with Bob’s key and ask “Request to join Onboarding Pilot.” His application should be pending.
3. As Alice, ask “Show pending participants for Onboarding Pilot.” Then ask “Approve Bob for Onboarding Pilot” and choose the approval option in the terminal.
4. As Alice, ask “Show approved participants for Onboarding Pilot” or “Set Onboarding Pilot to active.”

## Connect an MCP client

Configure a Streamable HTTP MCP connection at `http://127.0.0.1:2000/eve/v1/mcp`. For a hosted agent, use the deployment origin with the same path. Set the `Authorization` header to `Bearer <personal key>` using the key for the account that should run the tools.

MCP clients can create, list, inspect, and update projects, submit applications, and list participants when signed in as the owner. These calls run directly against the project database. For participant approval, ask the agent in terminal chat and confirm the application's approval when prompted.

## Deploy to Vercel

Install and sign in to the Vercel CLI, then run `npm exec -- eve link` to create or select the project. Use a Vercel project with AI Gateway access.

1. In Supabase, open **Connect** and copy the **Transaction pooler** connection string into Vercel’s **Production** `DATABASE_URL`. Also set `PROJECT_AGENT_USERS` in that environment. The deployed agent uses the project’s Vercel identity for AI Gateway.
2. Apply `db/schema.sql` in the Supabase SQL Editor. To apply it from the terminal, set your local `DATABASE_URL` to the same Supabase project’s **Session pooler** connection string and run `npm run db:migrate`.
3. Run `npm run deploy` to publish to Production.
4. Set `PROJECT_AGENT_URL` to the returned HTTPS URL and repeat the two-user workflow with `npm run chat` and the production personal keys.

The schema enables row-level security and removes Supabase Data API grants on the agent tables. The agent accesses them through its server-side PostgreSQL connection. [Supabase connection modes](https://supabase.com/docs/guides/database/connecting-to-postgres)

See the [Vercel eve deployment guide](https://vercel.com/docs/frameworks/agents/eve) for project linking and deployment details.
