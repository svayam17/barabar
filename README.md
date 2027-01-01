# Splitright

Split expenses and settle up, for a fixed list of 24 people. Made by Soconn.

## Put it on Vercel
1. On vercel.com, choose Add New, then Project, and import this repository.
2. Before deploying, add two environment variables:
   - `TEAM_CODE`: the code everyone types to get in. At least 6 characters.
   - `ADMIN_PERSON`: one name from `lib/people.ts`. That person can reset a forgotten PIN.
3. Deploy, then open the project's Storage tab, create a Neon database and connect it to the project.
4. Redeploy once so the app picks up the database. Tables are made on the first visit.

Keep the repository private: it holds the list of names.

## On soconn.in
The app lives at `/splitright` (set in `lib/base.ts`). A small Cloudflare Worker, `cloudflare/worker.js`, runs on the route
`soconn.in/splitright*` and passes visitors through to the Vercel address. If that address changes, update `APP` in the Worker.
Don't add soconn.in itself as a domain on this project: that would replace the website.

## Run it locally
`node scripts/devdb.mjs` starts a throwaway database. Copy `.env.example` to `.env.local`, fill it in, then `npm run dev`.
Tests: `npm test`.
