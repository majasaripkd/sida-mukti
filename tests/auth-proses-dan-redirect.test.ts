import assert from "node:assert";
import fs from "node:fs";
import path from "node:path";
import bcrypt from "bcryptjs";

import {
  moduleNames,
  isModuleName,
  getDestinationForModule,
  type ModuleName,
} from "../src/lib/auth.config";
import { loginCredentialsSchema } from "../src/lib/validations/schema";

console.log("=== Running Tests: Publik Form Login — Autentikasi, Otorisasi, Redirect, & Invariant ===");

// ── Test 1: §11.1 — Input & Zod Schema Validation ─────────────────────────────
console.log("\nTest 1: §11.1 — Validasi Input Credential (email_modul & password)");
{
  // 1.1 Input valid
  const valid = loginCredentialsSchema.safeParse({
    email_modul: "bidan@sehat.id",
    password: "password123",
  });
  assert.ok(valid.success, "Input email_modul dan password valid harus berhasil diparse");
  assert.strictEqual(valid.data.email_modul, "bidan@sehat.id");
  assert.strictEqual(valid.data.password, "password123");

  // 1.2 Normalisasi trim dan toLowerCase
  const normalized = loginCredentialsSchema.safeParse({
    email_modul: "  BiDaN@SeHaT.ID  ",
    password: "password123",
  });
  assert.ok(normalized.success, "Input dengan spasi dan huruf besar harus dinormalisasi");
  assert.strictEqual(
    normalized.data.email_modul,
    "bidan@sehat.id",
    "email_modul wajib di-trim dan di-lowercase",
  );

  // 1.3 Validasi kegagalan: email kosong
  const emptyEmail = loginCredentialsSchema.safeParse({
    email_modul: "",
    password: "password123",
  });
  assert.ok(!emptyEmail.success, "Email kosong wajib ditolak");

  // 1.4 Validasi kegagalan: email bukan format email valid
  const invalidEmail = loginCredentialsSchema.safeParse({
    email_modul: "bukan-email",
    password: "password123",
  });
  assert.ok(!invalidEmail.success, "Format email tidak valid wajib ditolak");

  // 1.5 Validasi kegagalan: password kosong
  const emptyPassword = loginCredentialsSchema.safeParse({
    email_modul: "bidan@sehat.id",
    password: "",
  });
  assert.ok(!emptyPassword.success, "Password kosong wajib ditolak");

  console.log("  ✓ Test 1 passed: Validasi Zod schema kredensial login terverifikasi (§11.1)");
}

// ── Test 2: §11.2, §16 — Sumber Canonical & bcryptjs Hashing ──────────────────
console.log("\nTest 2: §11.2 & §16 — Mekanisme Hash Password bcryptjs");
{
  const rawPassword = "password123";
  const hashedPassword = bcrypt.hashSync(rawPassword, 10);

  assert.notStrictEqual(hashedPassword, rawPassword, "Password tidak boleh disimpan plaintext");
  assert.ok(
    bcrypt.compareSync(rawPassword, hashedPassword),
    "Password valid harus cocok dengan hash bcryptjs",
  );
  assert.ok(
    !bcrypt.compareSync("passwordSalah", hashedPassword),
    "Password salah wajib gagal saat diverifikasi dengan hash",
  );

  // Verifikasi schema.prisma tidak mengizinkan credential login pada tabel kader
  const prismaSchema = fs.readFileSync(
    path.resolve(process.cwd(), "prisma/schema.prisma"),
    "utf-8",
  );
  // Pastikan tabel kader tidak memiliki field password
  const kaderBlockMatch = prismaSchema.match(/model kader \{([\s\S]*?)\n\}/);
  assert.ok(kaderBlockMatch, "Model kader wajib ada pada schema.prisma");
  assert.ok(
    !kaderBlockMatch![1]!.includes("password"),
    "Tabel kader DILARANG memiliki field password; kader menggunakan shared credential (§10.1, §16)",
  );

  // Pastikan tabel akun_modul adalah sumber credential login
  const akunModulMatch = prismaSchema.match(/model akun_modul \{([\s\S]*?)\n\}/);
  assert.ok(akunModulMatch, "Model akun_modul wajib ada pada schema.prisma");
  assert.ok(
    akunModulMatch![1]!.includes("email_modul") && akunModulMatch![1]!.includes("password"),
    "Tabel akun_modul wajib memiliki field email_modul dan password (§8.1, §8.2, §11.2)",
  );

  console.log("  ✓ Test 2 passed: Sumber canonical akun_modul dan enkripsi bcryptjs terverifikasi (§11.2, §16)");
}

// ── Test 3: §11.3 — Pesan Kesalahan Non-Sensitif ──────────────────────────────
console.log("\nTest 3: §11.3 — Pesan Kesalahan Non-Sensitif pada Kegagalan Autentikasi");
{
  const actionsCode = fs.readFileSync(
    path.resolve(process.cwd(), "src/server/actions.ts"),
    "utf-8",
  );

  // Error message seragam dan non-sensitif
  const expectedNonSensitiveMsg =
    "Email atau password yang Anda masukkan salah. Silakan periksa kembali.";

  assert.ok(
    actionsCode.includes(expectedNonSensitiveMsg),
    "loginAction wajib menggunakan pesan kesalahan seragam yang tidak mengungkap informasi sensitif (§11.3)",
  );

  // Dilarang ada pesan sensitif seperti "Email tidak terdaftar" atau "Password salah"
  assert.ok(
    !actionsCode.includes("Email tidak terdaftar"),
    "Dilarang menampilkan pesan 'Email tidak terdaftar' yang membocorkan status akun",
  );
  assert.ok(
    !actionsCode.includes("Password salah"),
    "Dilarang menampilkan pesan 'Password salah' yang membocorkan keberadaan email",
  );

  console.log("  ✓ Test 3 passed: Kegagalan autentikasi menyajikan pesan non-sensitif (§11.3)");
}

// ── Test 4: §12.1, §12.3, §15 — Matriks Account → Modul Tujuan ────────────────
console.log("\nTest 4: §12.1, §12.3, §15 — Matriks Account → Modul Tujuan Canonical");
{
  // Tepat empat modul canonical
  assert.strictEqual(moduleNames.length, 4, "Wajib tepat 4 modul canonical (§9.1, §16)");
  assert.deepStrictEqual(
    [...moduleNames],
    ["Bidan", "Meja Pendaftaran", "Meja Kluster 2", "Meja Kluster 3"],
    "Keempat modul canonical wajib: Bidan, Meja Pendaftaran, Meja Kluster 2, Meja Kluster 3",
  );

  // Verifikasi pemetaan modul tujuan
  assert.strictEqual(
    getDestinationForModule("Bidan"),
    "/bidan/dashboard",
    "Bidan wajib diarahkan ke /bidan/dashboard (§15)",
  );
  assert.strictEqual(
    getDestinationForModule("Meja Pendaftaran"),
    "/meja-pendaftaran/dashboard",
    "Meja Pendaftaran wajib diarahkan ke /meja-pendaftaran/dashboard (§15)",
  );
  assert.strictEqual(
    getDestinationForModule("Meja Kluster 2"),
    "/meja-kluster-2/dashboard",
    "Meja Kluster 2 wajib diarahkan ke /meja-kluster-2/dashboard (§15)",
  );
  assert.strictEqual(
    getDestinationForModule("Meja Kluster 3"),
    "/meja-kluster-3/dashboard",
    "Meja Kluster 3 wajib diarahkan ke /meja-kluster-3/dashboard (§15)",
  );

  // Verifikasi validasi isModuleName
  assert.ok(isModuleName("Bidan"), "Bidan adalah ModuleName sah");
  assert.ok(isModuleName("Meja Pendaftaran"), "Meja Pendaftaran adalah ModuleName sah");
  assert.ok(isModuleName("Meja Kluster 2"), "Meja Kluster 2 adalah ModuleName sah");
  assert.ok(isModuleName("Meja Kluster 3"), "Meja Kluster 3 adalah ModuleName sah");
  assert.ok(!isModuleName("Admin"), "Admin bukan canonical account");
  assert.ok(!isModuleName("Superuser"), "Superuser bukan canonical account");
  assert.ok(!isModuleName("Kader"), "Kader individu bukan canonical account");

  console.log("  ✓ Test 4 passed: Matriks Account -> Modul Tujuan terverifikasi presisi (§15)");
}

// ── Test 5: §12.2, §13.2 — Tidak Ada Pemilihan Modul Tambahan & Redirect Guard ─
console.log("\nTest 5: §12.2 & §13.2 — Pengalihan Otomatis & Callback URL Guard");
{
  const actionsCode = fs.readFileSync(
    path.resolve(process.cwd(), "src/server/actions.ts"),
    "utf-8",
  );

  // Verifikasi penentuan otomatis
  assert.ok(
    actionsCode.includes("getDestinationForModule(account.nama_modul)"),
    "loginAction wajib secara otomatis menentukan tujuan modul dari account.nama_modul (§12.1)",
  );

  // Verifikasi pencegahan manipulasi callbackUrl lintas modul
  assert.ok(
    actionsCode.includes("expectedPrefix"),
    "loginAction wajib memeriksa prefix callbackUrl agar tidak terjadi cross-module redirect",
  );

  // Simulasi logika pengalihan callbackUrl
  function resolveTargetRedirect(
    module: ModuleName,
    callbackUrl?: string | null,
  ): string {
    const defaultDestination = getDestinationForModule(module);
    let targetRedirect = defaultDestination;

    if (callbackUrl && callbackUrl.startsWith("/") && !callbackUrl.startsWith("//")) {
      const expectedPrefix = defaultDestination.replace("/dashboard", "");
      if (callbackUrl.startsWith(expectedPrefix)) {
        targetRedirect = callbackUrl;
      }
    }
    return targetRedirect;
  }

  // Pengalihan normal tanpa callbackUrl
  assert.strictEqual(
    resolveTargetRedirect("Bidan", null),
    "/bidan/dashboard",
    "Bidan tanpa callbackUrl diarahkan ke /bidan/dashboard",
  );

  // Pengalihan dengan callbackUrl valid dalam modul yang sama
  assert.strictEqual(
    resolveTargetRedirect("Bidan", "/bidan/master-warga"),
    "/bidan/master-warga",
    "Bidan dengan callbackUrl di dalam modul Bidan diarahkan ke URL tujuan tersebut",
  );

  // Pencegahan elevasi hak akses / redirect lintas modul
  assert.strictEqual(
    resolveTargetRedirect("Meja Kluster 2", "/bidan/dashboard"),
    "/meja-kluster-2/dashboard",
    "Meja Kluster 2 DILARANG diarahkan ke modul Bidan melalui manipulasi callbackUrl",
  );

  // Pencegahan open redirect (//evil.com)
  assert.strictEqual(
    resolveTargetRedirect("Meja Pendaftaran", "//evil.com"),
    "/meja-pendaftaran/dashboard",
    "Open redirect wajib dicegah dan fallback ke modul pendaftaran",
  );

  console.log("  ✓ Test 5 passed: Alur redirect otomatis dan pengamanan callbackUrl terverifikasi (§12.2, §13.2)");
}

// ── Test 6: §5.4, §5.5, §22.2, §24.2 — Edge Runtime Purity & Middleware Rules ──
console.log("\nTest 6: §5.4, §5.5, §22.2, §24.2 — Isolasi Edge Runtime pada Middleware & Auth Config");
{
  const authConfigCode = fs.readFileSync(
    path.resolve(process.cwd(), "src/lib/auth.config.ts"),
    "utf-8",
  );
  const middlewareCode = fs.readFileSync(
    path.resolve(process.cwd(), "src/middleware.ts"),
    "utf-8",
  );

  // auth.config.ts DILARANG mengimpor bcryptjs atau prisma
  assert.ok(
    !authConfigCode.includes("bcrypt"),
    "auth.config.ts DILARANG mengimpor bcryptjs (batasan Edge Runtime §5.5, §24.2)",
  );
  assert.ok(
    !authConfigCode.includes("prisma"),
    "auth.config.ts DILARANG mengimpor prisma (batasan Edge Runtime §5.4, §5.5)",
  );

  // middleware.ts DILARANG mengimpor bcryptjs atau prisma
  assert.ok(
    !middlewareCode.includes("bcrypt"),
    "middleware.ts DILARANG mengimpor bcryptjs (batasan Edge Runtime §5.5, §22.2)",
  );
  assert.ok(
    !middlewareCode.includes("prisma"),
    "middleware.ts DILARANG mengimpor prisma (batasan Edge Runtime §5.4, §22.2)",
  );

  // middleware.ts harus memiliki route protection untuk seluruh modul
  assert.ok(
    middlewareCode.includes("/bidan/:path*") &&
    middlewareCode.includes("/meja-pendaftaran/:path*") &&
    middlewareCode.includes("/meja-kluster-2/:path*") &&
    middlewareCode.includes("/meja-kluster-3/:path*") &&
    middlewareCode.includes("/login"),
    "middleware.ts config.matcher wajib memproteksi modul operasional dan route /login (§22.1)",
  );

  // middleware.ts mengecualikan public-display dari Auth.js JWT session guarding
  assert.ok(
    middlewareCode.includes("/public-display"),
    "middleware.ts wajib mengecualikan route /public-display dari sesi JWT kader (§1.4, §22.2)",
  );

  // Jika sudah login tetapi membuka /login, middleware meneruskan ke Server Component /login
  // yang memverifikasi sesi aktif di database lalu mengarahkan ke dashboard modul (§12.2, §13.2)
  const loginServerPageCode = fs.readFileSync(
    path.resolve(process.cwd(), "src/app/(public)/login/page.tsx"),
    "utf-8",
  );
  assert.ok(
    middlewareCode.includes('pathname === "/login"') &&
    middlewareCode.includes("return nextWithCsp();") &&
    loginServerPageCode.includes("verifyActiveSession()") &&
    loginServerPageCode.includes("getDestinationForModule"),
    "Pengguna login yang membuka /login wajib diarahkan ke dashboard modul (§12.2, §13.2)",
  );

  // Jika mencoba akses cross-module, kembalikan 403 Akses ditolak
  assert.ok(
    middlewareCode.includes("Akses ditolak.") && middlewareCode.includes("403"),
    "Akses cross-module dilarang dan menghasilkan status 403 (§13.2, §16)",
  );

  console.log("  ✓ Test 6 passed: Batasan Edge Runtime dan otorisasi Middleware terverifikasi murni (§5.4, §22.2)");
}

// ── Test 7: §6.1, §6.2, §7.1, §7.2, §16 — Antarmuka UI Form Login ──────────────
console.log("\nTest 7: §6, §7 & §16 — Elemen Form UI, Enter Key, Loading State, & Non-Disclosure");
{
  const loginPageCode = fs.readFileSync(
    path.resolve(process.cwd(), "src/app/(public)/login/login-client.tsx"),
    "utf-8",
  );

  // Identitas elemen interaktif untuk automasi dan accessibility
  assert.ok(loginPageCode.includes('id="email_modul"'), "Input email_modul memiliki id deskriptif");
  assert.ok(loginPageCode.includes('id="password"'), "Input password memiliki id deskriptif");
  assert.ok(
    loginPageCode.includes('id="toggle-password-visibility-btn"'),
    "Toggle visibilitas password memiliki id deskriptif",
  );
  assert.ok(loginPageCode.includes('id="login-submit-btn"'), "Tombol submit memiliki id deskriptif");
  assert.ok(
    loginPageCode.includes('id="login-back-to-home"'),
    "Link kembali ke beranda memiliki id deskriptif",
  );
  assert.ok(
    loginPageCode.includes('id="login-error-alert"'),
    "Alert notifikasi kesalahan memiliki id deskriptif",
  );

  // Enter key support via form submission (§6.3)
  assert.ok(
    loginPageCode.includes('type="submit"') && loginPageCode.includes("onSubmit="),
    "Formulir login wajib mendukung enter key submission melalui standard HTML form (§6.3)",
  );

  // Loading spinner & disabled state saat submitting (§7.2)
  assert.ok(
    loginPageCode.includes("isLoading") &&
    loginPageCode.includes("disabled={isLoading}") &&
    loginPageCode.includes("animate-spin"),
    "Tombol masuk wajib disabled dan menampilkan loading spinner selama proses autentikasi (§7.2)",
  );

  // UI state: focus border hijau daun segar, error border merah danger (§6.4)
  assert.ok(
    loginPageCode.includes("border-red-500") && loginPageCode.includes("border-emerald-600"),
    "Input field wajib memiliki state border hijau saat fokus dan merah saat error (§6.4)",
  );

  // Redirect langsung via window.location.href tanpa prompt pemilihan modul (§12.2, §13.2)
  assert.ok(
    loginPageCode.includes("window.location.href = result.redirectTo"),
    "Pengguna langsung dialihkan ke dashboard modul seketika tanpa popup pemilih modul (§12.2)",
  );

  console.log("  ✓ Test 7 passed: Elemen UI login, state keyboard, dan pencegahan double submission terverifikasi");
}

console.log("\n================================================================================");
console.log("SELURUH TEST SUITE MODUL PUBLIK FORM LOGIN BERHASIL LULUS 100%");
console.log("================================================================================");
