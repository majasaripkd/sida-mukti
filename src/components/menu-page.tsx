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
 */
export function MenuPage({ children, title }: Readonly<MenuPageProps>) {
  return (
    <section aria-labelledby="page-title">
      <h1 id="page-title" className="sr-only">
        {title}
      </h1>
      {children}
    </section>
  );
}

