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

console.log("Seeding test database: sida_mukti_test...");

execSync("npx tsx prisma/seed.ts", {
  env: {
    ...process.env,
    ...envTest,
    DATABASE_URL: envTest.DATABASE_URL,
    DIRECT_URL: envTest.DIRECT_URL,
  },
  stdio: "inherit",
});

console.log("Seeding to sida_mukti_test finished successfully!");
