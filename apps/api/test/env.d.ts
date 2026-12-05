declare namespace Cloudflare {
  interface Env {
    DB: D1Database;
    CACHE: KVNamespace;
    CHAT: DurableObjectNamespace;
    TEST_MIGRATIONS: { name: string; queries: string[] }[];
    ID_ENC_KEY: string;
  }
}
