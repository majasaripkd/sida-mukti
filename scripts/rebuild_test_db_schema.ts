import { PrismaClient } from "@prisma/client";
import { execSync } from "child_process";
import * as dotenv from "dotenv";
import * as fs from "fs";
import { extractDatabaseName, TEST_DATABASE_NAME, PROD_DATABASE_KEYWORD } from "../tests/safety-sensor";

const envTest = dotenv.parse(fs.readFileSync(".env.test", "utf-8"));

const dbName = extractDatabaseName(envTest.DATABASE_URL || "");
const directDbName = extractDatabaseName(envTest.DIRECT_URL || "");

const isDbNameSafe = (name: string) => (name as string) === (TEST_DATABASE_NAME as string) && !(name as string).includes(PROD_DATABASE_KEYWORD);
if (!isDbNameSafe(dbName) || !isDbNameSafe(directDbName)) {
  throw new Error(`SAFETY ERROR: URL is not pointing to ${TEST_DATABASE_NAME} safely! dbName=${dbName}`);
}

const prismaTest = new PrismaClient({
  datasources: { db: { url: envTest.DIRECT_URL } },
});

async function main() {
  console.log(`Membersihkan schema public pada database test: ${TEST_DATABASE_NAME}...`);
  await prismaTest.$executeRawUnsafe("DROP SCHEMA public CASCADE;");
  await prismaTest.$executeRawUnsafe("CREATE SCHEMA public;");
  console.log("Schema public berhasil di-reset bersih.");

  await prismaTest.$disconnect();

  console.log("Menjalankan prisma db push ke test database...");
  execSync("npx prisma db push --skip-generate", {
    env: {
      ...process.env,
      DATABASE_URL: envTest.DATABASE_URL,
      DIRECT_URL: envTest.DIRECT_URL,
    },
    stdio: "inherit",
  });

  console.log("Menjalankan seed awal ke test database...");
  execSync("npx tsx prisma/seed.ts", {
    env: {
      ...process.env,
      ...envTest,
      DATABASE_URL: envTest.DATABASE_URL,
      DIRECT_URL: envTest.DIRECT_URL,
    },
    stdio: "inherit",
  });

  console.log("Database test sida_mukti_test berhasil disiapkan dengan skema canonical 100%!");
}

main().catch((err) => {
  console.error("Gagal rebuild test db:", err);
  process.exit(1);
});
