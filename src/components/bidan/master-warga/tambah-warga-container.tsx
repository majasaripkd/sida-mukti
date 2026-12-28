"use client";

import React from "react";
import { UserPlus } from "lucide-react";
import { MenuPage } from "@/components/menu-page";
import { MenuHeaderCard } from "@/components/ui/menu-header-card";
import { TambahWargaModal } from "./tambah-warga-modal";

interface TambahWargaContainerProps {
  title?: string;
}

export function TambahWargaContainer({
  title = "Tambah Warga",
}: Readonly<TambahWargaContainerProps>) {
  return (
    <MenuPage title={title}>
      <div className="flex flex-col space-y-5 pb-8">
        <MenuHeaderCard
          icon={UserPlus}
          title="Tambah Warga"
          description="Tambahkan data warga baru secara manual dengan pengecekan NIK otomatis dan isi relasi keluarga berdasarkan No. KK."
        />

        <TambahWargaModal variant="page" isOpen={true} />
      </div>
    </MenuPage>
  );
}
