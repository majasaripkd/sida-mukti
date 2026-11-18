import React from "react";
import prisma from "@/lib/prisma";
import { LandingContent } from "@/components/landing-content";
import { getBerandaStats } from "@/server/beranda";
import { getActiveKaderOrganogram } from "@/server/kader";
import { getActiveJadwalPosyandu, getBidanKontak } from "@/server/landing";
import { getStrukturOrganisasiGrouped } from "@/server/data";

export const dynamic = "force-dynamic";
export const revalidate = 0;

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

  return (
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
  );
}
