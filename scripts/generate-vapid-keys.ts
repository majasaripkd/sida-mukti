import webpush from "web-push";

/**
 * Skrip untuk menghasilkan sepasang kunci VAPID (Voluntary Application Server Identification)
 * untuk standar W3C Web Push Notification.
 *
 * Jalankan dengan: npx tsx scripts/generate-vapid-keys.ts
 */
function main() {
  const vapidKeys = webpush.generateVAPIDKeys();

  console.log("=== VAPID KEYS BERHASIL DIGENERATE ===");
  console.log("");
  console.log("Salin konfigurasi berikut ke file .env dan .env.example:");
  console.log("");
  console.log(`NEXT_PUBLIC_VAPID_PUBLIC_KEY="${vapidKeys.publicKey}"`);
  console.log(`VAPID_PRIVATE_KEY="${vapidKeys.privateKey}"`);
  console.log(`VAPID_SUBJECT="mailto:admin@posyandusidamukti.id"`);
  console.log("");
}

main();
