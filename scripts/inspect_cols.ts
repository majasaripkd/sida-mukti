import { PrismaClient } from "@prisma/client";
import * as dotenv from "dotenv";
import * as fs from "fs";

const envProd = dotenv.parse(fs.readFileSync(".env", "utf-8"));
const envTest = dotenv.parse(fs.readFileSync(".env.test", "utf-8"));

const prismaProd = new PrismaClient({ datasources: { db: { url: envProd.DIRECT_URL } } });
const prismaTest = new PrismaClient({ datasources: { db: { url: envTest.DIRECT_URL } } });

async function main() {
  const prodCols = await prismaProd.$queryRaw<Array<{ column_name: string; data_type: string; udt_name: string }>>`
    SELECT column_name, data_type, udt_name 
    FROM information_schema.columns 
    WHERE table_name = 'riwayat_pendaftaran'
    ORDER BY ordinal_position;
  `;
  const testCols = await prismaTest.$queryRaw<Array<{ column_name: string; data_type: string; udt_name: string }>>`
    SELECT column_name, data_type, udt_name 
    FROM information_schema.columns 
    WHERE table_name = 'riwayat_pendaftaran'
    ORDER BY ordinal_position;
  `;

  console.log("PROD columns for riwayat_pendaftaran:");
  console.log(prodCols.map((c) => `${c.column_name} (${c.data_type} / ${c.udt_name})`));

  console.log("\nTEST columns for riwayat_pendaftaran:");
  console.log(testCols.map((c) => `${c.column_name} (${c.data_type} / ${c.udt_name})`));
}

main().finally(async () => {
  await prismaProd.$disconnect();
  await prismaTest.$disconnect();
});
