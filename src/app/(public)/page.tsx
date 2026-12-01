import React from "react";
import type { Metadata } from "next";
import prisma from "@/lib/prisma";
import { LandingContent } from "@/components/landing-content";
import { getBerandaStats } from "@/server/beranda";
import { getActiveKaderOrganogram } from "@/server/kader";
import { getActiveJadwalPosyandu, getBidanKontak } from "@/server/landing";
import { getStrukturOrganisasiGrouped } from "@/server/data";
import {
  SEO_HOME_DESCRIPTION,
  SEO_HOME_TITLE,
  SEO_OPEN_GRAPH_IMAGES,
  SITE_NAME,
  buildPosyanduJsonLd,
  resolveSiteUrl,
} from "@/lib/seo";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export const metadata: Metadata = {
  title: {
    absolute: SEO_HOME_TITLE,
  },
  description: SEO_HOME_DESCRIPTION,
  alternates: {
    canonical: "/",
  },
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      "max-image-preview": "large",
      "max-snippet": -1,
      "max-video-preview": -1,
    },
  },
  openGraph: {
    type: "website",
    locale: "id_ID",
    url: "/",
    siteName: SITE_NAME,
    title: SEO_HOME_TITLE,
    description: SEO_HOME_DESCRIPTION,
    images: SEO_OPEN_GRAPH_IMAGES,
  },
  twitter: {
    card: "summary",
    title: SEO_HOME_TITLE,
    description: SEO_HOME_DESCRIPTION,
    images: [SEO_OPEN_GRAPH_IMAGES[0]!.url],
  },
};

// §19.1 Motion Design Landing Page is handled in LandingContent
// Server Component fetching dynamic content & real-time stats
export default async function LandingPage() {
  const [
    layananKesehatan,
    dokumentasiBeranda,
    berandaStats,
    kaderList,
    pkdGroups,
    fkdGroups,
    activeJadwalList,
    bidanKontak,
  ] = await Promise.all([
    prisma.layanan_kesehatan.findMany({
      orderBy: { id: "asc" },
    }),
    prisma.dokumentasi_beranda.findMany({
      orderBy: { slot_urutan: "asc" },
    }),
    getBerandaStats(),
    getActiveKaderOrganogram(),
    getStrukturOrganisasiGrouped("PKD"),
    getStrukturOrganisasiGrouped("FKD"),
    getActiveJadwalPosyandu(),
    getBidanKontak(),
  ]);

  const structuredData = buildPosyanduJsonLd(resolveSiteUrl());

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(structuredData).replace(/</g, "\\u003c"),
        }}
      />
      <LandingContent
        layananKesehatan={layananKesehatan}
        dokumentasiBeranda={dokumentasiBeranda}
        initialStats={berandaStats}
        kaderList={kaderList}
        pkdGroups={pkdGroups}
        fkdGroups={fkdGroups}
        activeJadwalList={activeJadwalList}
        bidanKontak={bidanKontak}
      />
    </>
  );
}
