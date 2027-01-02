/* eslint-disable @typescript-eslint/no-explicit-any */
// Mock server-only before loading server modules
import Module from "node:module";
const origLoad = (Module as unknown as { _load: (request: string, parent: unknown, isMain: boolean) => unknown })._load;
(Module as unknown as { _load: (request: string, parent: unknown, isMain: boolean) => unknown })._load = function (request: string, parent: unknown, isMain: boolean) {
  if (request === "server-only") return {};
  return origLoad.call(this, request, parent, isMain);
};

import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import React from "react";
(globalThis as unknown as { React: typeof React }).React = React;
import { renderToStaticMarkup } from "react-dom/server";

test("Suite Pengujian Sinkronisasi Data Profil Bidan pada Landing Page (Saluran Kontak Resmi)", async (t) => {
  const { default: prisma } = await import("../src/lib/prisma");

  const { getBidanKontak } = await import("../src/server/landing");
  const { getBidanProfile, updateBidanProfile } = await import("../src/server/bidan-profile");
  const { GET: getKontakApi } = await import("../src/app/api/v1/landing/kontak/route");

  // Cleanup & restore guard
  const initialProfile = await getBidanProfile();
  assert.ok(initialProfile, "Fixture profil Bidan wajib tersedia");

  await t.test("1. getBidanKontak Mengembalikan Data Bidan Lengkap (Foto, Nama, Alamat, RT/RW)", async () => {
    const kontak = await getBidanKontak();
    assert.ok(kontak, "getBidanKontak wajib mengembalikan objek data");
    assert.equal(typeof kontak.namaBidan, "string");
    assert.equal(typeof kontak.noHp, "string");
    assert.equal(typeof kontak.email, "string");
    assert.ok(kontak.fotoProfil === null || typeof kontak.fotoProfil === "string");
    assert.equal(typeof kontak.alamat, "string");
    assert.equal(typeof kontak.rtRw, "string");
  });

  await t.test("2. Endpoint API /api/v1/landing/kontak Mengembalikan Response 200 dengan Data Kontak Lengkap", async () => {
    const res = await getKontakApi();
    assert.equal(res.status, 200);
    const json = await res.json();
    assert.equal(json.success, true);
    assert.ok(json.data);
    assert.equal(json.data.namaBidan, initialProfile.nama_bidan);
    assert.equal(json.data.alamat, initialProfile.alamat);
    assert.equal(json.data.rtRw, initialProfile.rt_rw);
  });

  await t.test("3. Pembaruan Profil Bidan via updateBidanProfile Tersinkronisasi Real-Time ke getBidanKontak & API", async () => {
    const originalNama = initialProfile.nama_bidan;
    const originalAlamat = initialProfile.alamat;
    const originalRtRw = initialProfile.rt_rw;

    const testNama = "Bdn. Nanda Azahra, S.Tr.Keb";
    const testAlamat = "Jl. Posyandu Sejahtera No. 88, Majasari";
    const testRtRw = "02/05";

    try {
      // Update profil bidan
      const updated = await updateBidanProfile({
        nama_bidan: testNama,
        alamat: testAlamat,
        rt_rw: testRtRw,
      });

      assert.equal(updated.nama_bidan, testNama);
      assert.equal(updated.alamat, testAlamat);
      assert.equal(updated.rt_rw, testRtRw);

      // Verifikasi getBidanKontak langsung tersinkronisasi
      const kontak = await getBidanKontak();
      assert.equal(kontak.namaBidan, testNama, "Nama Bidan di landing page wajib tersinkronisasi");
      assert.equal(kontak.alamat, testAlamat, "Alamat Bidan di landing page wajib tersinkronisasi");
      assert.equal(kontak.rtRw, testRtRw, "RT/RW Bidan di landing page wajib tersinkronisasi");

      // Verifikasi API route juga mengembalikan data yang diperbarui
      const apiRes = await getKontakApi();
      const apiJson = await apiRes.json();
      assert.equal(apiJson.data.namaBidan, testNama);
      assert.equal(apiJson.data.alamat, testAlamat);
      assert.equal(apiJson.data.rtRw, testRtRw);
    } finally {
      // Restore initial data
      await prisma.bidan.update({
        where: { id: initialProfile.id },
        data: {
          nama_bidan: originalNama,
          alamat: originalAlamat,
          rt_rw: originalRtRw,
        },
      });
    }
  });

  await t.test("4. File HubungiKamiSection & LandingContent Memiliki Struktur Komponen dan Sinkronisasi Sesuai Spesifikasi", async () => {
    const hubungiKamiPath = path.resolve(process.cwd(), "src/components/landing/hubungi-kami-section.tsx");
    const landingContentPath = path.resolve(process.cwd(), "src/components/landing-content.tsx");
    const publicPagePath = path.resolve(process.cwd(), "src/app/(public)/page.tsx");

    const hubungiKamiCode = fs.readFileSync(hubungiKamiPath, "utf-8");
    const landingContentCode = fs.readFileSync(landingContentPath, "utf-8");
    const publicPageCode = fs.readFileSync(publicPagePath, "utf-8");

    // Verifikasi keberadaan elemen profil bidan di HubungiKamiSection
    assert.ok(hubungiKamiCode.includes('id="profil-bidan"'), "Profil Bidan harus memiliki container #profil-bidan");
    assert.ok(hubungiKamiCode.includes('id="profil-bidan-nama"'), "Nama Bidan harus memiliki elemen #profil-bidan-nama");
    assert.ok(hubungiKamiCode.includes('id="profil-bidan-alamat"'), "Alamat Bidan harus memiliki elemen #profil-bidan-alamat");
    assert.ok(hubungiKamiCode.includes('id="profil-bidan-rtrw"'), "RT/RW Bidan harus memiliki elemen #profil-bidan-rtrw");

    // Verifikasi sinkronisasi reaktif di LandingContent
    assert.ok(landingContentCode.includes("sida_mukti_bidan_updated"), "LandingContent harus mendengarkan event sida_mukti_bidan_updated");
    assert.ok(landingContentCode.includes("sida_mukti_bidan_sync_ts"), "LandingContent harus mendengarkan storage key sida_mukti_bidan_sync_ts");
    assert.ok(landingContentCode.includes("/api/v1/landing/kontak"), "LandingContent harus memanggil /api/v1/landing/kontak");

    // Verifikasi konfigurasi ISR & region sin1 di public page
    assert.ok(publicPageCode.includes("export const revalidate = 60"), "Landing page harus disetel ISR revalidate = 60");
    assert.ok(publicPageCode.includes('export const preferredRegion = "sin1"'), "Landing page harus disetel preferredRegion = sin1");
    assert.ok(!publicPageCode.includes("force-dynamic"), "Landing page tidak boleh lagi menggunakan force-dynamic");
  });

  await t.test("5. Nama Lengkap beserta Gelar Bidan Desa Tampil Utuh Tanpa Pemotongan Elipsis pada Mode Mobile", async () => {
    const { HubungiKamiSection } = await import("../src/components/landing/hubungi-kami-section");
    const sampleLongName = "Bdn. Ristiana Embarwati, S.Tr.Keb.";
    const markup = renderToStaticMarkup(
      React.createElement(HubungiKamiSection, {
        bidanKontak: {
          namaBidan: sampleLongName,
          noHp: "081234567890",
          noHpDisplay: "+62 812-3456-7890",
          whatsAppUrl: "https://wa.me/6281234567890",
          email: "bidan@sehat.id",
          fotoProfil: null,
          alamat: "Jl. Purbalingga - Klampok, Perumahan Majasari, Majasari, Bukateja, Purbalingga, 53382",
          rtRw: "01/05",
        },
      })
    );

    const namaMatch = markup.match(/<h4[^>]*id="profil-bidan-nama"[^>]*>([\s\S]*?)<\/h4>/);
    assert.ok(namaMatch, "Elemen h4#profil-bidan-nama wajib dirender");

    const namaTag = namaMatch[0];
    const classMatch = namaTag.match(/class="([^"]*)"/);
    assert.ok(classMatch && classMatch[1] !== undefined, "Elemen h4#profil-bidan-nama wajib memiliki atribut class");

    const classTokens = (classMatch[1] ?? "").split(/\s+/);
    assert.ok(!classTokens.includes("line-clamp-1"), "Nama Bidan tidak boleh menggunakan line-clamp-1 agar tidak terpotong elipsis (...) di mobile");
    assert.ok(!classTokens.includes("truncate"), "Nama Bidan tidak boleh menggunakan truncate agar tidak terpotong di mobile");
    assert.ok(classTokens.includes("break-words"), "Nama Bidan wajib menggunakan break-words agar membungkus baris dengan rapi");
    assert.ok(classTokens.includes("text-sm") && classTokens.includes("sm:text-lg"), "Hierarki ukuran huruf Nama Bidan (text-sm sm:text-lg) wajib terjaga di atas alamat dan RT/RW");
    assert.ok(classTokens.includes("font-bold"), "Nama Bidan wajib tetap menggunakan font-bold");
    assert.ok((namaMatch[1] ?? "").includes(sampleLongName), "Nama lengkap beserta gelar Bidan wajib tampil utuh");
    assert.ok(markup.includes("flex-1 min-w-0"), "Kolom data diri Bidan wajib memiliki flex-1 min-w-0 untuk pembungkusan teks yang aman");
  });

  await prisma.$disconnect();
});
