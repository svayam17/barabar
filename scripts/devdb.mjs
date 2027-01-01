// A throwaway Postgres for local testing. Data is lost when it stops.
// DATABASE_URL=postgres://postgres:postgres@127.0.0.1:5433/postgres
import { PGlite } from "@electric-sql/pglite";
import { PGLiteSocketServer } from "@electric-sql/pglite-socket";

const port = Number(process.env.PORT ?? 5433);
const server = new PGLiteSocketServer({ db: await PGlite.create(), port, host: "127.0.0.1", maxConnections: 10 });
await server.start();
console.log(`Test database on 127.0.0.1:${port}`);
for (const s of ["SIGINT", "SIGTERM"]) process.on(s, () => server.stop().finally(() => process.exit(0)));
