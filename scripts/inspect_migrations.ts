import { PrismaClient } from "@prisma/client";
import * as dotenv from "dotenv";
import * as fs from "fs";

const envProd = dotenv.parse(fs.readFileSync(".env", "utf-8"));
const envTest = dotenv.parse(fs.readFileSync(".env.test", "utf-8"));

const prismaProd = new PrismaClient({ datasources: { db: { url: envProd.DIRECT_URL } } });
const prismaTest = new PrismaClient({ datasources: { db: { url: envTest.DIRECT_URL } } });

async function main() {
  const prodMigrations: any[] = await prismaProd.$queryRaw`
    SELECT migration_name, finished_at FROM _prisma_migrations ORDER BY migration_name;
  `;
  const testMigrations: any[] = await prismaTest.$queryRaw`
    SELECT migration_name, finished_at FROM _prisma_migrations ORDER BY migration_name;
  `;

  console.log("PROD migrations count:", prodMigrations.length);
  console.log("TEST migrations count:", testMigrations.length);
}

main().finally(async () => {
  await prismaProd.$disconnect();
  await prismaTest.$disconnect();
});
