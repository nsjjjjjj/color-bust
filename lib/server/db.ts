import postgres from "postgres";

let client: postgres.Sql<{ bigint: number }> | null = null;

/** One small pool per server instance. The URL is only ever in the host's settings. */
export function sql(): postgres.Sql<{ bigint: number }> {
  if (client) return client;
  const address = process.env.POSTGRES_URL;
  if (!address) throw new Error("POSTGRES_URL is not set.");
  const url = new URL(address);
  // Supabase adds query flags for other drivers that Postgres itself rejects.
  url.search = "";
  client = postgres(url.href, {
    ssl: "require",
    prepare: false, // the pooler hands out a different connection per transaction
    max: 3,
    idle_timeout: 20,
    connect_timeout: 10,
    onnotice: () => undefined,
    types: {
      bigint: { to: 20, from: [20], parse: Number, serialize: String },
    },
  });
  return client;
}
