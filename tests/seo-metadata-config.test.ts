// Mock server-only sebelum memuat modul page/server agar pengujian dapat menginspeksi metadata ekspor
import Module from "node:module";
const origLoad = (Module as unknown as { _load: (request: string, parent: unknown, isMain: boolean) => unknown })._load;
(Module as unknown as { _load: (request: string, parent: unknown, isMain: boolean) => unknown })._load = function (
  request: string,
  parent: unknown,
  isMain: boolean
) {
  if (request === "server-only") return {};
  return origLoad.call(this, request, parent, isMain);
};

// Pastikan sensor pengaman aktif dan seluruh pengujian terkunci ke database testing sida_mukti_test
import "./safety-sensor";

import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

import {
  DEFAULT_PRODUCTION_SITE_URL,
  LOCAL_DEV_SITE_URL,
  OFFICIAL_GOOGLE_MAPS_URL,
  ROBOTS_DISALLOW_PATHS,
  buildPosyanduJsonLd,
  resolveSiteUrl,
} from "../src/lib/seo";
import robots from "../src/app/robots";
import sitemap, { dynamic as sitemapDynamic } from "../src/app/sitemap";

const ROOT_DIR = path.resolve(process.cwd());

function readWorkspaceFile(relativePath: string): string {
  return fs.readFileSync(path.join(ROOT_DIR, relativePath), "utf-8");
}

function withTemporaryEnv<T>(
  overrides: Record<string, string | undefined>,
  fn: () => T,
): T {
  const backup: Record<string, string | undefined> = {};
  for (const key of Object.keys(overrides)) {
    backup[key] = process.env[key];
    const nextVal = overrides[key];
    if (nextVal === undefined) {
      delete process.env[key];
    } else {
      process.env[key] = nextVal;
    }
  }

  try {
    return fn();
  } finally {
    for (const key of Object.keys(overrides)) {
      const prevVal = backup[key];
      if (prevVal === undefined) {
        delete process.env[key];
      } else {
        process.env[key] = prevVal;
      }
    }
  }
}

test("Optimasi SEO Website SIPM Posyandu Sida Mukti", async (t) => {
  await t.test("1. Resolver Domain Base URL (Prioritas Env Produksi & Fallback Aman)", () => {
    // Prioritas 1: NEXT_PUBLIC_SITE_URL
    assert.equal(
      resolveSiteUrl({
        NODE_ENV: "production",
        NEXT_PUBLIC_SITE_URL: "https://www.sipm-sidamukti.my.id/",
        VERCEL_PROJECT_PRODUCTION_URL: "other.vercel.app",
        VERCEL_URL: "preview.vercel.app",
      }),
      "https://www.sipm-sidamukti.my.id",
    );

    // Normalisasi tanpa skema & trailing slash
    assert.equal(
      resolveSiteUrl({
        NODE_ENV: "production",
        NEXT_PUBLIC_SITE_URL: "www.sipm-sidamukti.my.id///",
      }),
      "https://www.sipm-sidamukti.my.id",
    );

    // Prioritas 2: VERCEL_PROJECT_PRODUCTION_URL saat NEXT_PUBLIC_SITE_URL kosong
    assert.equal(
      resolveSiteUrl({
        NODE_ENV: "production",
        NEXT_PUBLIC_SITE_URL: "  ",
        VERCEL_PROJECT_PRODUCTION_URL: "www.sipm-sidamukti.my.id",
        VERCEL_URL: "sipm-sidamukti-preview.vercel.app",
      }),
      "https://www.sipm-sidamukti.my.id",
    );

    // Prioritas 3: VERCEL_URL saat dua env teratas tidak tersedia
    assert.equal(
      resolveSiteUrl({
        NODE_ENV: "production",
        VERCEL_URL: "sipm-sidamukti-git-main.vercel.app",
      }),
      "https://sipm-sidamukti-git-main.vercel.app",
    );

    // Fallback aman build/produksi vs development lokal
    assert.equal(
      DEFAULT_PRODUCTION_SITE_URL,
      "https://www.sipm-sidamukti.my.id",
    );
    assert.equal(
      resolveSiteUrl({ NODE_ENV: "production" }),
      DEFAULT_PRODUCTION_SITE_URL,
    );
    assert.equal(
      resolveSiteUrl({ NODE_ENV: "development" }),
      LOCAL_DEV_SITE_URL,
    );
  });

  await t.test("2. Konfigurasi robots.ts Mengizinkan Beranda & Memblokir Rute Internal", () => {
    withTemporaryEnv(
      {
        NEXT_PUBLIC_SITE_URL: "https://www.sipm-sidamukti.my.id",
        VERCEL_PROJECT_PRODUCTION_URL: undefined,
        VERCEL_URL: undefined,
      },
      () => {
        const result = robots();
        const rulesList = Array.isArray(result.rules) ? result.rules : [result.rules];
        const defaultRule = rulesList[0];
        assert.ok(defaultRule, "Rule utama robots.txt harus tersedia");
        assert.equal(defaultRule.userAgent, "*");

        const allowList = Array.isArray(defaultRule.allow)
          ? defaultRule.allow
          : [defaultRule.allow];
        assert.ok(allowList.includes("/"), "robots.txt wajib mengizinkan crawling beranda '/'");

        const disallowList = Array.isArray(defaultRule.disallow)
          ? defaultRule.disallow
          : [defaultRule.disallow];
        for (const blockedPath of [
          "/api/",
          "/login",
          "/public-display",
          "/bidan/",
          "/meja-pendaftaran/",
          "/meja-kluster-2/",
          "/meja-kluster-3/",
        ]) {
          assert.ok(
            disallowList.includes(blockedPath),
            `robots.txt wajib melarang perayapan rute ${blockedPath}`,
          );
        }
        assert.deepEqual(disallowList, ROBOTS_DISALLOW_PATHS);
        assert.equal(
          result.sitemap,
          "https://www.sipm-sidamukti.my.id/sitemap.xml",
          "robots.txt wajib mencantumkan URL sitemap.xml produksi lengkap",
        );
      },
    );

    withTemporaryEnv(
      {
        NEXT_PUBLIC_SITE_URL: undefined,
        VERCEL_PROJECT_PRODUCTION_URL: undefined,
        VERCEL_URL: undefined,
      },
      () => {
        const fallbackRobots = robots();
        assert.equal(
          fallbackRobots.sitemap,
          "https://www.sipm-sidamukti.my.id/sitemap.xml",
          "robots.txt fallback tanpa env wajib memakai domain produksi resmi baru",
        );
      },
    );
  });

  await t.test("3. Konfigurasi sitemap.ts Mendaftarkan Beranda Publik dengan Prioritas 1.0", () => {
    assert.equal(
      sitemapDynamic,
      "force-static",
      "src/app/sitemap.ts wajib mengekspor dynamic = 'force-static' untuk prerender Edge CDN",
    );
    const sitemapSource = readWorkspaceFile("src/app/sitemap.ts");
    assert.ok(
      sitemapSource.includes('export const dynamic = "force-static"'),
      "src/app/sitemap.ts wajib memuat deklarasi export const dynamic = \"force-static\"",
    );

    withTemporaryEnv(
      {
        NEXT_PUBLIC_SITE_URL: "https://www.sipm-sidamukti.my.id",
        VERCEL_PROJECT_PRODUCTION_URL: undefined,
        VERCEL_URL: undefined,
      },
      () => {
        const entries = sitemap();
        assert.equal(entries.length, 1, "sitemap.xml hanya mendaftarkan beranda publik utama");
        const homeEntry = entries[0];
        assert.ok(homeEntry, "Entri beranda pada sitemap.xml wajib tersedia");
        assert.equal(homeEntry.url, "https://www.sipm-sidamukti.my.id/");
        assert.equal(homeEntry.priority, 1.0);
        assert.ok(homeEntry.lastModified instanceof Date);
        assert.ok(
          homeEntry.changeFrequency === "weekly" ||
            homeEntry.changeFrequency === "daily" ||
            homeEntry.changeFrequency === "monthly",
          "sitemap.xml wajib memiliki frekuensi pembaruan berkala",
        );
      },
    );

    withTemporaryEnv(
      {
        NEXT_PUBLIC_SITE_URL: undefined,
        VERCEL_PROJECT_PRODUCTION_URL: undefined,
        VERCEL_URL: undefined,
      },
      () => {
        const fallbackEntries = sitemap();
        assert.equal(
          fallbackEntries[0]?.url,
          "https://www.sipm-sidamukti.my.id/",
          "sitemap.xml fallback tanpa env wajib memakai domain produksi resmi baru",
        );
      },
    );
  });

  await t.test("4. Metadata Global layout.tsx & Integritas PWA / Font / Scroll Restoration", () => {
    const layoutSource = readWorkspaceFile("src/app/layout.tsx");
    for (const expectedFragment of [
      "metadataBase",
      "applicationName",
      "title:",
      "default:",
      "template:",
      "description:",
      "keywords:",
      "authors:",
      "creator:",
      "openGraph:",
      "twitter:",
      "GOOGLE_SITE_VERIFICATION",
      'manifest: "/manifest.json"',
      'lang="id"',
      "scrollRestoration",
      "<PwaRegister />",
      "/favicon.ico",
      "/icons/icon-192x192.png",
      "/icons/icon-512x512.png",
      "/icons/apple-touch-icon.png",
    ]) {
      assert.ok(
        layoutSource.includes(expectedFragment),
        `src/app/layout.tsx wajib memuat konfigurasi ${expectedFragment}`,
      );
    }
  });

  await t.test("5. Metadata Beranda & JSON-LD pada src/app/(public)/page.tsx", async () => {
    const pageModule = await import("../src/app/(public)/page");
    const pageMetadata = pageModule.metadata;
    assert.ok(pageMetadata, "src/app/(public)/page.tsx wajib mengekspor metadata");

    const titleObj = pageMetadata.title as { absolute?: string } | string | undefined;
    const titleText =
      typeof titleObj === "string" ? titleObj : titleObj?.absolute ?? "";
    assert.ok(titleText.includes("SIPM"), "Title beranda harus memuat SIPM");
    assert.ok(
      titleText.includes("Posyandu Sida Mukti"),
      "Title beranda harus memuat Posyandu Sida Mukti",
    );
    assert.ok(titleText.includes("ILP"), "Title beranda harus memuat ILP");
    assert.ok(titleText.includes("Majasari"), "Title beranda harus memuat Majasari");
    assert.ok(titleText.includes("Purbalingga"), "Title beranda harus memuat Purbalingga");

    const desc = pageMetadata.description ?? "";
    assert.ok(desc.includes("Posyandu Sida Mukti"));
    assert.ok(desc.includes("PKD Majasari"));
    assert.ok(desc.includes("Kluster 2"));
    assert.ok(desc.includes("Kluster 3"));

    assert.equal(
      pageMetadata.alternates?.canonical,
      "/",
      "Canonical beranda harus mengarah ke root '/' yang tersambung ke metadataBase",
    );

    assert.deepEqual(pageMetadata.robots, {
      index: true,
      follow: true,
      googleBot: {
        index: true,
        follow: true,
        "max-image-preview": "large",
        "max-snippet": -1,
        "max-video-preview": -1,
      },
    });

    assert.ok(pageMetadata.openGraph, "Open Graph beranda wajib tersedia");
    assert.ok(pageMetadata.twitter, "Twitter Card beranda wajib tersedia");

    // Verifikasi aset gambar OG & ikon ada di folder public
    assert.ok(fs.existsSync(path.join(ROOT_DIR, "public/icons/icon-512x512.png")));
    assert.ok(fs.existsSync(path.join(ROOT_DIR, "public/images/logo_posyandu.png")));

    // Verifikasi JSON-LD WebSite, MedicalClinic & GovernmentService
    const jsonLd = buildPosyanduJsonLd("https://www.sipm-sidamukti.my.id");
    assert.equal(jsonLd["@context"], "https://schema.org");
    assert.equal(jsonLd["@graph"].length, 3);

    const websiteNode = jsonLd["@graph"].find(
      (node) => node["@type"] === "WebSite",
    ) as Record<string, unknown> | undefined;
    assert.ok(websiteNode, "JSON-LD wajib menyertakan entitas schema @type: 'WebSite'");
    assert.equal(websiteNode["@id"], "https://www.sipm-sidamukti.my.id/#website");
    assert.equal(websiteNode["url"], "https://www.sipm-sidamukti.my.id/");
    assert.equal(websiteNode["name"], "SIPM Posyandu Sida Mukti");
    assert.equal(websiteNode["inLanguage"], "id-ID");
    assert.deepEqual(websiteNode["alternateName"], [
      "SIPM",
      "SIPM Sidamukti",
      "Sistem Informasi Posyandu Sida Mukti",
      "Posyandu Sida Mukti",
    ]);
    assert.deepEqual(websiteNode["publisher"], {
      "@id": "https://www.sipm-sidamukti.my.id/#medical-clinic",
    });
    assert.deepEqual(websiteNode["about"], {
      "@id": "https://www.sipm-sidamukti.my.id/#medical-clinic",
    });

    const serialized = JSON.stringify(jsonLd);
    assert.ok(serialized.includes("https://www.sipm-sidamukti.my.id/"));
    assert.ok(serialized.includes('"WebSite"'));
    assert.ok(serialized.includes('"MedicalClinic"'));
    assert.ok(serialized.includes('"GovernmentService"'));
    assert.ok(serialized.includes("Posyandu Sida Mukti (SIPM)"));
    assert.ok(serialized.includes("Poliklinik Kesehatan Desa (PKD) Majasari"));
    assert.ok(serialized.includes("Jl. Majasari, Dusun 1, Majasari"));
    assert.ok(serialized.includes("Kec. Bukateja"));
    assert.ok(serialized.includes("Kabupaten Purbalingga, Jawa Tengah"));
    assert.ok(serialized.includes("53382"));
    assert.ok(serialized.includes(OFFICIAL_GOOGLE_MAPS_URL));
    assert.ok(serialized.includes("Integrasi Layanan Primer (ILP)"));
    assert.ok(serialized.includes("Kluster 2 Ibu dan Anak"));
    assert.ok(serialized.includes("Kluster 3 Dewasa dan Lansia"));

    // Pastikan helper server layanan & dokumentasi, rendering JSON-LD, dan props LandingContent tetap utuh
    const pageSource = readWorkspaceFile("src/app/(public)/page.tsx");
    assert.ok(pageSource.includes('type="application/ld+json"'));
    assert.ok(pageSource.includes("getLayananKesehatanList"));
    assert.ok(pageSource.includes("getDokumentasiBerandaList"));
    assert.ok(pageSource.includes("<LandingContent"));
  });

  await t.test("6. HTTP Header X-Robots-Tag & Keamanan PWA pada next.config.mjs", async () => {
    const configUrl = pathToFileURL(path.join(ROOT_DIR, "next.config.mjs")).href;
    const loadedConfig = (await import(configUrl)).default as {
      headers: () => Promise<
        Array<{ source: string; headers: Array<{ key: string; value: string }> }>
      >;
    };

    const headerRules = await loadedConfig.headers();
    const expectedNoindexSources = [
      "/login",
      "/public-display",
      "/bidan/:path*",
      "/meja-pendaftaran/:path*",
      "/meja-kluster-2/:path*",
      "/meja-kluster-3/:path*",
    ];

    for (const source of expectedNoindexSources) {
      const rule = headerRules.find((item) => item.source === source);
      assert.ok(rule, `next.config.mjs wajib mendefinisikan header rule untuk ${source}`);
      const robotsHeader = rule.headers.find((h) => h.key === "X-Robots-Tag");
      assert.deepEqual(robotsHeader, {
        key: "X-Robots-Tag",
        value: "noindex, nofollow",
      });
    }

    // Pastikan beranda publik '/' tidak diberi noindex pada header global
    const globalRule = headerRules.find((item) => item.source === "/:path*");
    assert.ok(globalRule, "Rule keamanan global /:path* wajib tetap dipertahankan");
    assert.equal(
      globalRule.headers.some((h) => h.key === "X-Robots-Tag"),
      false,
      "Rule global /:path* tidak boleh memasang X-Robots-Tag",
    );

    const nextConfigSource = readWorkspaceFile("next.config.mjs");
    assert.ok(nextConfigSource.includes('TZ: "Asia/Jakarta"'));
    assert.ok(nextConfigSource.includes("outputFileTracingIncludes"));
    assert.ok(nextConfigSource.includes('handler: "NetworkOnly"'));
    assert.ok(nextConfigSource.includes("withPWA"));
  });

  await t.test("7. Verifikasi manifest.json, Pembersihan File Verifikasi GSC Lama, .env.example, & Teks Landing Page", () => {
    const manifest = JSON.parse(readWorkspaceFile("public/manifest.json")) as {
      id: string;
      name: string;
      short_name: string;
      description?: string;
      start_url: string;
      display: string;
      background_color: string;
      theme_color: string;
      icons: Array<{ src: string; sizes: string; type: string; purpose: string }>;
    };

    assert.equal(manifest.id, "/");
    assert.equal(manifest.name, "SIPM");
    assert.equal(manifest.short_name, "SIPM");
    assert.equal(manifest.start_url, "/");
    assert.equal(manifest.display, "standalone");
    assert.equal(manifest.background_color, "#ffffff");
    assert.equal(manifest.theme_color, "#ffffff");
    assert.equal(manifest.icons.length, 4);
    assert.ok(
      manifest.description &&
        manifest.description.includes("SIPM") &&
        manifest.description.includes("Posyandu Sida Mukti") &&
        manifest.description.includes("ILP") &&
        manifest.description.includes("Majasari"),
      "public/manifest.json wajib memiliki description SIPM Posyandu Sida Mukti (ILP Desa Majasari)",
    );

    assert.equal(
      fs.existsSync(path.join(ROOT_DIR, "public/google56bad35aa6d1ef5b.html")),
      false,
      "File verifikasi HTML Google Search Console lama harus sudah dihapus",
    );

    const envExample = readWorkspaceFile(".env.example");
    assert.ok(envExample.includes('NEXT_PUBLIC_SITE_URL="https://www.sipm-sidamukti.my.id"'));
    assert.ok(envExample.includes("GOOGLE_SITE_VERIFICATION"));
    assert.ok(envExample.includes("sipm-sidamukti.my.id"));
    assert.equal(
      envExample.includes("google56bad35aa6d1ef5b.html"),
      false,
      ".env.example tidak boleh lagi merujuk ke file verifikasi GSC lama",
    );
    assert.equal(
      envExample.includes("sipm-sidamukti.vercel.app"),
      false,
      ".env.example tidak boleh lagi memakai domain Vercel lama",
    );

    // Pastikan teks kanonikal di landing-content.tsx tetap utuh
    const landingContent = readWorkspaceFile("src/components/landing-content.tsx");
    for (const canonicalText of [
      "Sistem Informasi Posyandu",
      "Selamat Datang di",
      "Posyandu Sida Mukti",
      "Poliklinik Kesehatan Desa (PKD)",
      "warga Desa Majasari",
      "Lihat Jadwal Posyandu",
    ]) {
      assert.ok(
        landingContent.includes(canonicalText),
        `Teks kanonikal '${canonicalText}' pada landing-content.tsx harus tetap utuh`,
      );
    }
  });

  await t.test("8. Konfigurasi Region Vercel (sin1) & Preservasi Jadwal Crons", () => {
    const vercelConfig = JSON.parse(readWorkspaceFile("vercel.json")) as {
      regions?: string[];
      buildCommand?: string;
      crons?: Array<{ path: string; schedule: string }>;
    };

    assert.deepEqual(
      vercelConfig.regions,
      ["sin1"],
      "vercel.json wajib menyetel regions ke ['sin1'] (Singapura)",
    );
    assert.equal(
      vercelConfig.buildCommand,
      'if [ "$VERCEL_ENV" = "production" ]; then npx prisma migrate deploy && npm run build; else npm run build; fi',
      "buildCommand pada vercel.json harus tetap utuh tanpa perubahan",
    );
    assert.deepEqual(
      vercelConfig.crons,
      [
        {
          path: "/api/cron/queue-reset?action=all",
          schedule: "0 17 * * *",
        },
      ],
      "Jadwal crons pada vercel.json harus tetap utuh tanpa perubahan",
    );
  });
});
