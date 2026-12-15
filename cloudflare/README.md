# DRUID Relay on Cloudflare (second relay)

Same protocol as `server.py`; runs on the Cloudflare Workers Free plan (one SQLite-backed Durable Object,
WebSocket hibernation: idle phones cost nothing and stay connected).

## Deploy from the Cloudflare dashboard (no tools on your computer)

1. Sign up / log in at https://dash.cloudflare.com (free plan, no card needed).
2. **Workers & Pages → Create → Import a repository** → connect GitHub → choose `ghzmij/druid-relay`.
3. Settings of the project:
   - Project name: `druid-relay`
   - Root directory: leave as is (the config `wrangler.toml` is in the repository root)
   - Build command: leave empty; Deploy command: `npx wrangler deploy`
4. **Deploy.** The address is shown at the end: `https://druid-relay.<your-name>.workers.dev`
5. Check: open `https://druid-relay.<your-name>.workers.dev/health` → `"status":"OK"`.
6. Send the address to the developer: the apps use `wss://druid-relay.<your-name>.workers.dev/relay`.

Every push to the repository deploys again automatically.

## Or from a computer with Node.js

```
npx wrangler login
npx wrangler deploy
```
