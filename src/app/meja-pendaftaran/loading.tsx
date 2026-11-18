export default function MejaPendaftaranLoading() {
  return (
    <div
      aria-label="Memuat data Modul Meja Pendaftaran"
      aria-busy="true"
      className="space-y-6"
    >
      {/* 4 Kartu Metrik Antrean Meja Pendaftaran (Kemunculan Berurutan & Shimmer Lembut) */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[1, 2, 3, 4].map((i) => (
          <div
            key={i}
            className={`skeleton-stagger skeleton-delay-${i} rounded-2xl border border-border/50 bg-card/80 p-5 shadow-xs backdrop-blur-xs transition-all`}
          >
            <div className="flex items-center justify-between">
              <div className="h-4 w-28 rounded-md shimmer-soft" />
              <div className="h-10 w-10 rounded-xl shimmer-soft" />
            </div>
            <div className="mt-4 space-y-2">
              <div className="h-8 w-16 rounded-md shimmer-soft" />
              <div className="h-3.5 w-32 rounded-md shimmer-soft" />
            </div>
          </div>
        ))}
      </div>

      {/* Bilah Pencarian & Filter Antrean (Stagger Delay 5) */}
      <div className="skeleton-stagger skeleton-delay-5 flex flex-col gap-3 rounded-2xl border border-border/50 bg-card/80 p-4 shadow-xs backdrop-blur-xs sm:flex-row sm:items-center sm:justify-between">
        <div className="h-10 w-full max-w-md rounded-xl shimmer-soft" />
        <div className="flex items-center gap-2">
          <div className="h-10 w-32 rounded-xl shimmer-soft" />
          <div className="h-10 w-24 rounded-xl shimmer-soft" />
        </div>
      </div>

      {/* Area Konten Utama / Antrean & Pendaftaran (Stagger Delay 6) */}
      <div className="skeleton-stagger skeleton-delay-6 rounded-2xl border border-border/50 bg-card/80 p-6 shadow-xs backdrop-blur-xs">
        <div className="flex items-center justify-between border-b border-border/40 pb-4">
          <div className="h-5 w-44 rounded-md shimmer-soft" />
          <div className="h-8 w-28 rounded-lg shimmer-soft" />
        </div>
        <div className="mt-4 divide-y divide-border/30">
          {[1, 2, 3, 4, 5].map((row) => (
            <div
              key={row}
              className={`skeleton-stagger skeleton-delay-${Math.min(row + 4, 8)} flex items-center justify-between py-3.5`}
            >
              <div className="flex items-center gap-3">
                <div className="h-10 w-10 rounded-xl shimmer-soft" />
                <div className="space-y-1.5">
                  <div className="h-4 w-40 rounded-md shimmer-soft" />
                  <div className="h-3 w-28 rounded-md shimmer-soft" />
                </div>
              </div>
              <div className="hidden sm:block">
                <div className="h-4 w-32 rounded-md shimmer-soft" />
              </div>
              <div className="h-6 w-24 rounded-full shimmer-soft" />
              <div className="h-8 w-20 rounded-lg shimmer-soft" />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
