import { PrismaClient } from "@prisma/client";

// Gunakan DIRECT_URL untuk perintah DDL tingkat cluster
const directUrl = process.env.DIRECT_URL || process.env.DATABASE_URL;
const prisma = new PrismaClient({
  datasources: {
    db: {
      url: directUrl,
    },
  },
});

async function main() {
  console.log("Memeriksa keberadaan database sida_mukti_test...");
  const check = await prisma.$queryRawUnsafe<Array<{ datname: string }>>(
    "SELECT datname FROM pg_database WHERE datname = 'sida_mukti_test';"
  );

  if (check.length > 0) {
    console.log("Database 'sida_mukti_test' sudah ada!");
  } else {
    console.log("Database 'sida_mukti_test' belum ada. Mencoba membuat...");
    try {
      await prisma.$executeRawUnsafe("CREATE DATABASE sida_mukti_test;");
      console.log("Database 'sida_mukti_test' berhasil dibuat!");
    } catch (e: unknown) {
      const message = e instanceof Error ? e.message : String(e);
      console.error("Gagal membuat database:", message);
    }
  }
}

main()
  .catch(console.error)
  .finally(() => prisma.$disconnect());
