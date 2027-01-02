/**
 * Konfigurasi dan helper terpusat untuk optimasi SEO SIPM Posyandu Sida Mukti.
 * Menjaga konsistensi domain kanonikal, metadata global/beranda, robots.txt,
 * sitemap.xml, dan data terstruktur JSON-LD tanpa duplikasi logika.
 */

export const DEFAULT_PRODUCTION_SITE_URL = "https://www.sipm-sidamukti.my.id";
export const LOCAL_DEV_SITE_URL = "http://localhost:3000";

export const SITE_NAME = "SIPM Posyandu Sida Mukti";
export const APPLICATION_NAME = "SIPM — Sistem Informasi Posyandu Sida Mukti";

export const SEO_TITLE_DEFAULT =
  "SIPM Posyandu Sida Mukti — Sistem Informasi Posyandu ILP Desa Majasari";
export const SEO_TITLE_TEMPLATE = "%s | SIPM Posyandu Sida Mukti";
export const SEO_HOME_TITLE =
  "SIPM Posyandu Sida Mukti — Posyandu ILP Desa Majasari, Bukateja, Purbalingga";

export const SEO_DESCRIPTION =
  "Sistem Informasi Posyandu (SIPM) Posyandu Sida Mukti yang dikelola PKD Majasari, Kec. Bukateja, Kab. Purbalingga untuk layanan kesehatan terpadu ILP warga Desa Majasari.";

export const SEO_HOME_DESCRIPTION =
  "SIPM Posyandu Sida Mukti (PKD Majasari, Bukateja, Purbalingga): informasi jadwal posyandu ILP, layanan Kluster 2 Ibu dan Anak, serta Kluster 3 Dewasa dan Lansia.";

export const OFFICIAL_ADDRESS_TEXT =
  "Jl. Majasari, Dusun 1, Majasari, Kec. Bukateja, Kabupaten Purbalingga, Jawa Tengah 53382";
export const OFFICIAL_GOOGLE_MAPS_URL =
  "https://maps.app.goo.gl/CPbfF8HRnEW2QU188";

export const SEO_KEYWORDS: string[] = [
  "SIPM",
  "Sistem Informasi Posyandu",
  "SIPM Posyandu Sida Mukti",
  "Posyandu Sida Mukti",
  "Posyandu Sida Mukti Desa Majasari",
  "PKD Majasari",
  "Poliklinik Kesehatan Desa Majasari",
  "Posyandu",
  "ILP",
  "Integrasi Layanan Primer",
  "Posyandu ILP Majasari",
  "Posyandu ILP Bukateja",
  "Posyandu ILP Purbalingga",
  "Posyandu Desa Majasari",
  "Posyandu Kecamatan Bukateja",
  "Posyandu Kabupaten Purbalingga",
  "Jadwal Posyandu Desa Majasari",
  "Jadwal Posyandu Sida Mukti",
  "Posyandu Kluster 2 Ibu dan Anak Majasari",
  "Posyandu Kluster 3 Dewasa dan Lansia Majasari",
  "Layanan Kesehatan PKD Majasari",
  "Bidan Desa Majasari Purbalingga",
];

export const SEO_OPEN_GRAPH_IMAGES = [
  {
    url: "/icons/icon-512x512.png",
    width: 512,
    height: 512,
    alt: "Logo SIPM Posyandu Sida Mukti Desa Majasari",
  },
  {
    url: "/images/logo_posyandu.png",
    width: 500,
    height: 500,
    alt: "Logo Posyandu Sida Mukti PKD Majasari",
  },
];

export const ROBOTS_DISALLOW_PATHS: string[] = [
  "/api/",
  "/login",
  "/public-display",
  "/bidan/",
  "/meja-pendaftaran/",
  "/meja-kluster-2/",
  "/meja-kluster-3/",
];

function normalizeSiteUrl(rawUrl?: string | null): string | null {
  if (!rawUrl) return null;
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;

  const hasProtocol = /^https?:\/\//i.test(trimmed);
  const isLocalHost = /^(localhost|127\.0\.0\.1)(:\d+)?(\/|$)/i.test(trimmed);
  const candidate = hasProtocol
    ? trimmed
    : `${isLocalHost ? "http" : "https"}://${trimmed}`;

  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return null;
    }
    if (!parsed.hostname) {
      return null;
    }
    const cleanPath =
      parsed.pathname === "/" ? "" : parsed.pathname.replace(/\/+$/, "");
    return `${parsed.origin}${cleanPath}`;
  } catch {
    return null;
  }
}

/**
 * Menentukan base URL kanonikal secara konsisten untuk metadataBase, canonical URL,
 * robots.txt, dan sitemap.xml:
 * 1. NEXT_PUBLIC_SITE_URL (prioritas utama)
 * 2. VERCEL_PROJECT_PRODUCTION_URL (domain produksi Vercel)
 * 3. VERCEL_URL (domain deployment Vercel)
 * 4. Fallback aman: localhost saat development lokal, domain produksi resmi saat build/produksi.
 */
export function resolveSiteUrl(env: NodeJS.ProcessEnv = process.env): string {
  const candidates = [
    env.NEXT_PUBLIC_SITE_URL,
    env.VERCEL_PROJECT_PRODUCTION_URL,
    env.VERCEL_URL,
  ];

  for (const candidate of candidates) {
    const normalized = normalizeSiteUrl(candidate);
    if (normalized) {
      return normalized;
    }
  }

  return env.NODE_ENV === "development"
    ? LOCAL_DEV_SITE_URL
    : DEFAULT_PRODUCTION_SITE_URL;
}

function buildPostalAddress() {
  return {
    "@type": "PostalAddress",
    streetAddress: "Jl. Majasari, Dusun 1, Majasari",
    addressLocality: "Kec. Bukateja",
    addressRegion: "Kabupaten Purbalingga, Jawa Tengah",
    postalCode: "53382",
    addressCountry: "ID",
  };
}

/**
 * Membangun data terstruktur JSON-LD (WebSite, MedicalClinic & GovernmentService)
 * untuk halaman beranda publik Posyandu Sida Mukti (SIPM).
 */
export function buildPosyanduJsonLd(siteUrl: string) {
  const canonicalUrl = `${siteUrl}/`;
  const websiteId = `${siteUrl}/#website`;
  const clinicId = `${siteUrl}/#medical-clinic`;
  const serviceId = `${siteUrl}/#government-service`;
  const postalAddress = buildPostalAddress();

  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "WebSite",
        "@id": websiteId,
        url: canonicalUrl,
        name: SITE_NAME,
        alternateName: [
          "SIPM",
          "SIPM Sidamukti",
          "Sistem Informasi Posyandu Sida Mukti",
          "Posyandu Sida Mukti",
        ],
        description: SEO_HOME_DESCRIPTION,
        inLanguage: "id-ID",
        publisher: {
          "@id": clinicId,
        },
        about: {
          "@id": clinicId,
        },
      },
      {
        "@type": "MedicalClinic",
        "@id": clinicId,
        name: "Posyandu Sida Mukti (SIPM)",
        alternateName: [
          "SIPM",
          "Sistem Informasi Posyandu Sida Mukti",
          "Posyandu Sida Mukti Desa Majasari",
          "Posyandu ILP Majasari",
        ],
        description: SEO_DESCRIPTION,
        url: canonicalUrl,
        image: `${siteUrl}/icons/icon-512x512.png`,
        logo: `${siteUrl}/images/logo_posyandu.png`,
        hasMap: OFFICIAL_GOOGLE_MAPS_URL,
        address: postalAddress,
        areaServed: {
          "@type": "AdministrativeArea",
          name: "Desa Majasari, Kec. Bukateja, Kabupaten Purbalingga, Jawa Tengah",
        },
        parentOrganization: {
          "@type": "MedicalOrganization",
          name: "Poliklinik Kesehatan Desa (PKD) Majasari",
          alternateName: "PKD Majasari",
          hasMap: OFFICIAL_GOOGLE_MAPS_URL,
          address: postalAddress,
        },
        availableService: [
          {
            "@type": "MedicalTherapy",
            name: "Integrasi Layanan Primer (ILP)",
            description:
              "Pelayanan kesehatan dasar terpadu lintas siklus hidup bagi seluruh warga Desa Majasari, Kecamatan Bukateja, Kabupaten Purbalingga.",
          },
          {
            "@type": "MedicalTherapy",
            name: "Kluster 2 Ibu dan Anak",
            description:
              "Layanan kesehatan ibu hamil, ibu nifas dan menyusui, bayi, balita, imunisasi dasar, serta anak dan remaja.",
          },
          {
            "@type": "MedicalTherapy",
            name: "Kluster 3 Dewasa dan Lansia",
            description:
              "Skrining kesehatan usia produktif (18–59 tahun) dan pemantauan kesehatan lanjut usia (60+ tahun).",
          },
        ],
      },
      {
        "@type": "GovernmentService",
        "@id": serviceId,
        name: "Sistem Informasi Posyandu (SIPM) — Posyandu Sida Mukti Desa Majasari",
        serviceType:
          "Integrasi Layanan Primer (ILP), Kluster 2 Ibu dan Anak, Kluster 3 Dewasa dan Lansia",
        description: SEO_HOME_DESCRIPTION,
        url: canonicalUrl,
        provider: {
          "@id": clinicId,
        },
        serviceOperator: {
          "@type": "Organization",
          name: "Poliklinik Kesehatan Desa (PKD) Majasari",
        },
        areaServed: {
          "@type": "AdministrativeArea",
          name: "Desa Majasari, Kec. Bukateja, Kabupaten Purbalingga, Jawa Tengah",
        },
        availableChannel: {
          "@type": "ServiceChannel",
          serviceUrl: canonicalUrl,
          serviceLocation: {
            "@type": "Place",
            name: "Poliklinik Kesehatan Desa (PKD) Majasari",
            hasMap: OFFICIAL_GOOGLE_MAPS_URL,
            address: postalAddress,
          },
        },
      },
    ],
  };
}
