import { PrismaClient } from "@prisma/client";
import * as dotenv from "dotenv";
import * as fs from "fs";

const envProd = dotenv.parse(fs.readFileSync(".env", "utf-8"));
const envTest = dotenv.parse(fs.readFileSync(".env.test", "utf-8"));

const prismaProd = new PrismaClient({
  datasources: { db: { url: envProd.DIRECT_URL } },
});

const prismaTest = new PrismaClient({
  datasources: { db: { url: envTest.DIRECT_URL } },
});

async function main() {
  const prodTables = await prismaProd.$queryRaw<Array<{ table_name: string }>>`
    SELECT table_name FROM information_schema.tables 
    WHERE table_schema='public' AND table_type='BASE TABLE'
    ORDER BY table_name;
  `;
  const testTables = await prismaTest.$queryRaw<Array<{ table_name: string }>>`
    SELECT table_name FROM information_schema.tables 
    WHERE table_schema='public' AND table_type='BASE TABLE'
    ORDER BY table_name;
  `;

  const prodList = prodTables.map((t) => t.table_name);
  const testList = testTables.map((t) => t.table_name);

  console.log("Prod tables count:", prodList.length);
  console.log("Test tables count:", testList.length);

  const missingInTest = prodList.filter((t) => !testList.includes(t));
  console.log("Missing in test database:", missingInTest);
}

main()
  .catch(console.error)
  .finally(async () => {
    await prismaProd.$disconnect();
    await prismaTest.$disconnect();
  });
