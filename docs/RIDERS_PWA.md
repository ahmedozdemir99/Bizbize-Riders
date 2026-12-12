# BizBize Riders PWA

The production web app is published from the maintained `neon-cloudflare-pilot` branch. The original project is separate (`main`). This branch contains the PWA, the isolated Cloudflare Worker, SQL migrations, and test fixtures; it does not contain accounts, conversations, backups or production credentials.

## Build
- Root: `npm ci`, then `VITE_RIDERS_API_URL=<public Worker origin> npm run build`. The URL is a public endpoint and does not contain secrets.
- Worker: `cd worker && npm ci && npm test`. Verify the SQL migrations in the dedicated Riders database only.
- Local end-to-end: run the Vite app against the isolated fixture using `PILOT_WORKER_TEST=1 npm run test:pilot`. See the test source for the expected local API and browser options.
- Keep database connection values and push credentials in the provider's settings, never in the repository.

Private media downloads require the current conversation's authenticated participant. Photos and recorded voice notes open inline when visible. Live location has 15-minute, 1-hour and 8-hour choices; the server enforces expiry. The PWA updates GPS while visible and does not promise background tracking after the screen is locked. Google Maps opens only after an explicit tap.
