import { execSync } from "child_process";
import * as fs from "fs";
import * as dotenv from "dotenv";

const envTestContent = fs.readFileSync(".env.test", "utf-8");
const envTest = dotenv.parse(envTestContent);

if (!envTest.DATABASE_URL || !envTest.DATABASE_URL.includes("sida_mukti_test")) {
  throw new Error("SAFETY CHECK FAILED: DATABASE_URL in .env.test is not pointing to sida_mukti_test!");
}
if (!envTest.DIRECT_URL || !envTest.DIRECT_URL.includes("sida_mukti_test")) {
  throw new Error("SAFETY CHECK FAILED: DIRECT_URL in .env.test is not pointing to sida_mukti_test!");
}

console.log("Syncing complete schema to test database: sida_mukti_test...");

execSync("npx prisma db push --skip-generate --accept-data-loss", {
  env: {
    ...process.env,
    DATABASE_URL: envTest.DATABASE_URL,
    DIRECT_URL: envTest.DIRECT_URL,
  },
  stdio: "inherit",
});

console.log("Full schema successfully synced to sida_mukti_test!");
