import type { ReactNode } from "react";

interface MenuPageProps {
  children?: ReactNode;
  title: ReactNode;
  /** @deprecated Kontrol sinkronisasi telah dipindahkan ke navbar (TopHeader). */
  titleSuffix?: ReactNode;
}

/**
 * MenuPage — Pembungkus halaman operasional seluruh modul.
 *
 * Judul halaman disembunyikan secara visual (`sr-only`) tanpa memakan ruang sedikit pun
 * sementara aksesibilitas screen reader tetap terjaga lewat `aria-labelledby="page-title"`.
 * Slot `#dashboard-header-toggle-portal` otomatis tersembunyi saat kosong (`empty:hidden`)
 * sehingga halaman non-Dashboard tidak menyisakan baris atau celah kosong di atas konten.
 */
export function MenuPage({ children, title }: Readonly<MenuPageProps>) {
  return (
    <section aria-labelledby="page-title">
      <h1 id="page-title" className="sr-only">
        {title}
      </h1>
      <div
        id="dashboard-header-toggle-portal"
        className="mb-3 flex items-center justify-end gap-2 empty:hidden"
      />
      {children}
    </section>
  );
}

