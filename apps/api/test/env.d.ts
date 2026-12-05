declare namespace Cloudflare {
  interface Env {
    DB: D1Database;
    CACHE: KVNamespace;
    CHAT: DurableObjectNamespace;
    MEDIA: R2Bucket;
    TEST_MIGRATIONS: { name: string; queries: string[] }[];
    ID_ENC_KEY: string;
  }
}
