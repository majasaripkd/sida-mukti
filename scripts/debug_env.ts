function extractDatabaseName(urlString: string): string {
  try {
    const parsed = new URL(urlString);
    return parsed.pathname.replace(/^\//, "").split("?")[0] || "";
  } catch {
    const match = urlString.match(/\/([^/?]+)(\?|$)/);
    return match && match[1] ? match[1] : "";
  }
}

const testUrl = "postgresql://neondb_owner:npg_mypG34AVgtqr@ep-noisy-wave-b3p2fu66-pooler.c-4.ap-southeast-1.aws.neon.tech/sida_mukti_test?sslmode=require&pgbouncer=true";
const prodUrl = "postgresql://neondb_owner:npg_mypG34AVgtqr@ep-noisy-wave-b3p2fu66-pooler.c-4.ap-southeast-1.aws.neon.tech/neondb?sslmode=require&pgbouncer=true";

console.log("testUrl DB:", extractDatabaseName(testUrl));
console.log("prodUrl DB:", extractDatabaseName(prodUrl));
