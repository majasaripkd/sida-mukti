import * as dotenv from "dotenv";
import * as fs from "fs";

function extractDatabaseName(urlString: string): string {
  try {
    const parsed = new URL(urlString);
    return parsed.pathname.replace(/^\//, "").split("?")[0] || "";
  } catch {
    const match = urlString.match(/\/([^/?]+)(\?|$)/);
    return match && match[1] ? match[1] : "";
  }
}

const envTest = fs.existsSync(".env.test") ? dotenv.parse(fs.readFileSync(".env.test", "utf-8")) : {};
const envProd = fs.existsSync(".env") ? dotenv.parse(fs.readFileSync(".env", "utf-8")) : {};

const testUrl =
  process.env.TEST_DATABASE_URL ||
  envTest.DATABASE_URL ||
  "postgresql://USER:PASSWORD@HOST-pooler.ap-southeast-1.aws.neon.tech/sida_mukti_test?sslmode=require&pgbouncer=true";
const prodUrl =
  process.env.DATABASE_URL ||
  envProd.DATABASE_URL ||
  "postgresql://USER:PASSWORD@HOST-pooler.ap-southeast-1.aws.neon.tech/neondb?sslmode=require&pgbouncer=true";

console.log("testUrl DB:", extractDatabaseName(testUrl));
console.log("prodUrl DB:", extractDatabaseName(prodUrl));
