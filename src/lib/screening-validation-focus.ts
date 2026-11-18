/**
 * Utility helper untuk mengelola deteksi elemen error, animasi highlight border merah (blink/pulse),
 * dan navigasi cepat (smooth scroll & auto-focus) pada seluruh form skrining Posyandu.
 */

/**
 * Mencari elemen DOM form yang menjadi target dari suatu pesan error validasi.
 * Menggunakan pemetaan kata kunci spesifik, pembatasan section, dan fallback pencarian kontekstual.
 */
export function findScreeningErrorTarget(errorMessage: string | null | undefined): HTMLElement | null {
  if (!errorMessage || typeof document === "undefined") return null;

  const msg = errorMessage.toLowerCase().trim();

  // 1. Ekstraksi nomor section jika ada (contoh: "Section 7", "Section 5", "Section 2")
  const sectionMatch = errorMessage.match(/section\s*(\d+)/i);
  const targetSectionNumber = sectionMatch ? sectionMatch[1] : null;

  let targetSectionEl: HTMLElement | null = null;
  if (targetSectionNumber) {
    targetSectionEl =
      document.querySelector<HTMLElement>(`section[data-section-title="Section ${targetSectionNumber}"]`) ??
      Array.from(document.querySelectorAll<HTMLElement>("section")).find((s) => {
        const h = s.querySelector("h2, h3, h4");
        return (h?.textContent ?? "").toLowerCase().includes(`section ${targetSectionNumber}`);
      }) ??
      null;
  }

  // 2. Pemetaan kata kunci spesifik ke ID elemen atau selector CSS
  const selectorCandidates: string[] = [];

  if (msg.includes("jenis imunisasi") || (msg.includes("imunisasi") && msg.includes("wajib diisi"))) {
    selectorCandidates.push("#field-jenis-imunisasi", "input[placeholder*='imunisasi' i]");
  } else if (msg.includes("imunisasi") && msg.includes("pilihan")) {
    selectorCandidates.push("#field-imunisasi", "[data-field='imunisasi']");
  } else if (msg.includes("porsi mt") || (msg.includes("porsi") && msg.includes("pangan lokal"))) {
    selectorCandidates.push("#field-porsi-mt-pangan-lokal", "input[placeholder*='porsi' i]");
  } else if (msg.includes("pangan lokal") && msg.includes("pilihan")) {
    selectorCandidates.push("#field-mt-pangan-lokal", "[data-field='mt_pangan_lokal']");
  } else if (msg.includes("gejala sakit") && (msg.includes("keterangan") || msg.includes("wajib diisi"))) {
    selectorCandidates.push("#field-deskripsi-gejala-sakit", "input[placeholder*='gejala' i]");
  } else if (msg.includes("gejala sakit") && msg.includes("pilihan")) {
    selectorCandidates.push("#field-gejala-sakit", "[data-field='gejala_sakit']");
  } else if (
    msg.includes("keterangan edukasi") ||
    msg.includes("edukasi yang diberikan") ||
    msg.includes("alasan tidak diberikan edukasi") ||
    msg.includes("alasan mengapa tidak diberikan edukasi") ||
    msg.includes("tulis edukasi")
  ) {
    selectorCandidates.push(
      "#keterangan-edukasi-ya",
      "#keterangan-edukasi-tidak",
      "#field-deskripsi-edukasi",
      "#s5-edukasi-ya",
      "#s5-edukasi-tidak",
      "#s6-edukasi-ya",
      "#s6-edukasi-tidak",
      "#skilas-s3-edukasi-ya",
      "#skilas-s3-edukasi-tidak",
      "#k3-s8-edukasi-ya",
      "#k3-s8-edukasi-tidak",
      "#aks-s3-edukasi-ya",
      "#aks-s3-edukasi-tidak",
      "#field-keterangan-edukasi",
      "#field-edukasi-diberikan",
      "#field-alasan-edukasi",
      "textarea[placeholder*='edukasi' i]",
      "input[placeholder*='edukasi' i]",
    );
  } else if (
    msg.includes("edukasi") &&
    (msg.includes("pilihan") || msg.includes("wajib diisi") || msg.includes("wajib dipilih"))
  ) {
    selectorCandidates.push("#field-edukasi", "[data-field='edukasi']");
  } else if (
    msg.includes("keterangan rujukan") ||
    msg.includes("keterangan rujuk") ||
    msg.includes("tulis rujukan") ||
    msg.includes("rujukan yang diberikan")
  ) {
    selectorCandidates.push(
      "#keterangan-rujuk-ya",
      "#keterangan-rujuk-tidak",
      "#field-deskripsi-rujuk",
      "#s5-rujuk-ya",
      "#s5-rujuk-tidak",
      "#s6-rujuk-ya",
      "#s6-rujuk-tidak",
      "#skilas-s3-rujuk-ya",
      "#skilas-s3-rujuk-tidak",
      "#k3-s8-rujuk-ya",
      "#k3-s8-rujuk-tidak",
      "#aks-s3-rujuk-ya",
      "#aks-s3-rujuk-tidak",
      "#field-keterangan-rujuk",
      "#field-rujukan-diberikan",
      "textarea[placeholder*='rujuk' i]",
      "input[placeholder*='rujuk' i]",
    );
  } else if (
    msg.includes("rujuk") &&
    (msg.includes("pilihan") || msg.includes("wajib diisi") || msg.includes("wajib dipilih"))
  ) {
    selectorCandidates.push("#field-rujuk", "[data-field='rujuk']");
  } else if (msg.includes("checklist perkembangan")) {
    selectorCandidates.push("#field-checklist-perkembangan");
  } else if (msg.includes("waktu ke posyandu") || msg.includes("tanggal maksimum")) {
    selectorCandidates.push(
      "#waktu-ke-posyandu",
      "#field-waktu-ke-posyandu",
      "#skilas-waktu-ke-posyandu",
      "#aks-waktu-ke-posyandu",
      "#waktu_ke_posyandu_kj",
      "input[type='date']",
    );
  } else if (msg.includes("berat badan") || msg.includes("bb wajib diisi")) {
    selectorCandidates.push(
      "#berat-badan",
      "#field-berat-badan",
      "#s2-berat-badan",
      "input[name*='berat' i]",
      "input[id*='berat' i]",
    );
  } else if (msg.includes("tinggi badan") || msg.includes("tb wajib diisi")) {
    selectorCandidates.push(
      "#tinggi-badan",
      "#field-tinggi-badan",
      "#field-panjang-tinggi-badan",
      "input[name*='tinggi' i]",
      "input[id*='tinggi' i]",
    );
  } else if (msg.includes("imt")) {
    selectorCandidates.push(
      "#field-imt",
      "#imt-display",
      "#berat-badan",
      "#field-berat-badan",
      "#s2-berat-badan",
    );
  } else if (msg.includes("usia kehamilan")) {
    selectorCandidates.push("#field-usia-kehamilan", "#usia-kehamilan");
  } else if (msg.includes("hamil anak ke")) {
    selectorCandidates.push("#field-hamil-anak-ke");
  } else if (msg.includes("anak ke")) {
    selectorCandidates.push("#field-anak-ke");
  } else if (msg.includes("jarak anak")) {
    selectorCandidates.push("#field-jarak-anak");
  } else if (msg.includes("bb sebelum hamil")) {
    selectorCandidates.push("#field-bb-sebelum-hamil");
  } else if (msg.includes("tb sebelum hamil")) {
    selectorCandidates.push("#field-tb-sebelum-hamil");
  } else if (msg.includes("tempat bersalin")) {
    selectorCandidates.push("#field-tempat-bersalin");
  } else if (msg.includes("cara persalinan")) {
    selectorCandidates.push("#field-cara-persalinan");
  } else if (msg.includes("tanggal bersalin")) {
    selectorCandidates.push("#field-tanggal-bersalin");
  } else if (msg.includes("kurva bb")) {
    selectorCandidates.push("#field-sesuai-kurva-bb");
  } else if (msg.includes("lila")) {
    selectorCandidates.push("#field-lila", "#s2-lila");
  } else if (msg.includes("kek")) {
    selectorCandidates.push("#field-kek");
  } else if (msg.includes("tekanan darah") || msg.includes("sistole")) {
    selectorCandidates.push(
      "[data-choice-chip-group='Tekanan Darah']",
      "[aria-label='Tekanan Darah']",
      "#field-sistole",
      "#s3-sistole",
      "#sistole",
    );
  } else if (msg.includes("kurva tekanan darah")) {
    selectorCandidates.push("#field-sesuai-kurva-tensi");
  } else if (msg.includes("skrining tbc") || msg.includes("pertanyaan skrining tbc")) {
    selectorCandidates.push(
      "#field-skrining-tbc",
      "#section-skrining-tbc",
      "#field-tbc-batuk",
      "#field-tbc-demam",
    );
  } else if (msg.includes("tablet ttd") || msg.includes("jumlah tablet")) {
    selectorCandidates.push("#field-jumlah-tablet-ttd");
  } else if (msg.includes("mendapatkan ttd")) {
    selectorCandidates.push("#field-dapat-ttd");
  } else if (msg.includes("konsumsi ttd")) {
    selectorCandidates.push("#field-konsumsi-ttd");
  } else if (msg.includes("komposisi") && msg.includes("pmt")) {
    selectorCandidates.push("#field-komposisi-pmt");
  } else if (msg.includes("mendapatkan pmt")) {
    selectorCandidates.push("#field-dapat-pmt");
  } else if (msg.includes("konsumsi pmt")) {
    selectorCandidates.push("#field-konsumsi-pmt");
  } else if (msg.includes("kelas ibu")) {
    selectorCandidates.push("#field-kelas-ibu-hamil");
  } else if (msg.includes("kapsul vitamin a") || msg.includes("jumlah kapsul")) {
    selectorCandidates.push("#field-jumlah-kapsul-vit-a");
  } else if (msg.includes("mendapatkan vitamin a")) {
    selectorCandidates.push("#field-dapat-vit-a");
  } else if (msg.includes("konsumsi vitamin a")) {
    selectorCandidates.push("#field-konsumsi-vit-a");
  } else if (msg.includes("menyusui")) {
    selectorCandidates.push("#field-menyusui");
  } else if (msg.includes("kb pasca persalinan")) {
    selectorCandidates.push("#field-kb-pasca-persalinan");
  } else if (msg.includes("headsss")) {
    selectorCandidates.push("#field-headsss", "#field-headsss-home");
  } else if (msg.includes("10 pertanyaan pada section 2")) {
    selectorCandidates.push("#field-section-barthel", "#section-barthel");
  } else if (msg.includes("indikator pada section 2")) {
    selectorCandidates.push("#field-section-skilas", "#section-skilas");
  } else if (msg.includes("pertanyaan pada section 2")) {
    selectorCandidates.push("#field-section-kj", "#section-kj");
  } else if (msg.includes("no hp") || msg.includes("nomor hp") || msg.includes("no. hp")) {
    selectorCandidates.push("#field-no-hp", "input[name*='hp' i]");
  }

  // Jika section target ditemukan, cari kandidat di dalam section tersebut terlebih dahulu
  if (targetSectionEl) {
    for (const sel of selectorCandidates) {
      const el = targetSectionEl.querySelector<HTMLElement>(sel);
      if (el && !isReferralStatusBadge(el)) return el;
    }
  }

  // Cari kandidat di seluruh dokumen
  for (const sel of selectorCandidates) {
    const el = document.querySelector<HTMLElement>(sel);
    if (el && !isReferralStatusBadge(el)) return el;
  }

  // Jika error menyebutkan section spesifik (misal Section 5 atau Section 6) dan belum menemukan field,
  // pilih field interaktif pertama di dalam section tersebut.
  if (targetSectionEl) {
    const firstField = targetSectionEl.querySelector<HTMLElement>(
      "input:not([disabled]), textarea:not([disabled]), select:not([disabled]), [data-choice-chip-group], [role='group']"
    );
    if (firstField && !isReferralStatusBadge(firstField)) {
      return firstField;
    }
  }

  // 3. Fallback pencarian kontekstual berbasis teks label pertanyaan di dalam FormField
  const textKeywords = extractKeywords(errorMessage);
  if (textKeywords.length > 0) {
    // Utamakan pencarian dalam section target jika ada
    const searchRoot = targetSectionEl ?? document;
    const allLabelsAndSpans = Array.from(
      searchRoot.querySelectorAll<HTMLElement>("span.font-medium, label, h4, h3")
    );

    for (const node of allLabelsAndSpans) {
      // Lewati status badge rujukan ("Tidak Wajib Rujuk", "Wajib Rujuk!")
      if (isReferralStatusBadge(node)) continue;

      const nodeText = (node.textContent ?? "").toLowerCase();
      const matchesAll = textKeywords.every((kw) => nodeText.includes(kw));

      if (matchesAll) {
        // Cari container FormField terdekat
        const container =
          node.closest(".grid") ??
          node.closest("[data-separator] > div") ??
          node.closest(".space-y-4");

        if (container) {
          // Cari input, textarea, select
          const inputOrSelect = container.querySelector<HTMLElement>("input, textarea, select");
          if (inputOrSelect) return inputOrSelect;

          // Cari choice chip group (pilihan kapsul)
          const choiceGroup = container.querySelector<HTMLElement>(
            "[data-choice-chip-group], [role='group']"
          );
          if (choiceGroup) return choiceGroup;

          return container as HTMLElement;
        }
      }
    }
  }

  return null;
}

/**
 * Memeriksa apakah suatu elemen DOM merupakan status badge rujukan ("Tidak Wajib Rujuk", "Wajib Rujuk!")
 * yang bukan merupakan input ataupun field formulir yang dapat diisi kader.
 */
export function isReferralStatusBadge(el: HTMLElement): boolean {
  if (el.closest("[data-referral-indicator]")) return true;

  const text = (el.textContent ?? "").toLowerCase().trim();
  if (text === "tidak wajib rujuk" || text === "wajib rujuk!" || text === "wajib rujuk") {
    return true;
  }

  // Badge indikator dengan lingkaran status berwarna (misal div rounded-full hijau/merah)
  const parent = el.closest(".flex.items-center.gap-2");
  if (parent && parent.querySelector(".rounded-full") && text.includes("rujuk")) {
    return true;
  }

  return false;
}

/**
 * Ekstraksi kata kunci penting dari pesan error (menghilangkan kata hubung umum).
 */
function extractKeywords(message: string): string[] {
  const stopWords = new Set([
    "pada", "di", "ke", "dan", "atau", "jika", "memilih", "wajib", "diisi",
    "dipilih", "dijawab", "section", "pertanyaan", "seluruh", "indikator",
    "adalah", "yang", "harus", "lebih", "dari", "pilihan", "tulis", "belum", "ditentukan"
  ]);
  return message
    .toLowerCase()
    .replace(/[.,/#!$%^&*;:{}=\-_`~()]/g, " ")
    .split(/\s+/)
    .filter((word) => word.length >= 3 && !stopWords.has(word));
}

/**
 * Memastikan FormSection parent tidak dalam keadaan ter-collapse.
 * Jika ter-collapse, picu tombol expand agar elemen terlihat.
 */
export function expandParentSectionIfNeeded(element: HTMLElement): void {
  const section = element.closest("section");
  if (!section) return;

  const content = section.querySelector<HTMLElement>("[id$='-content']");
  const isHidden = content ? content.hidden || content.classList.contains("hidden") : false;

  if (isHidden) {
    const expandBtn = section.querySelector<HTMLButtonElement>("button[aria-expanded='false']");
    if (expandBtn) {
      expandBtn.click();
    } else {
      const header = section.querySelector<HTMLElement>("div.cursor-pointer");
      if (header) header.click();
    }
  }
}

/**
 * Memberikan animasi berkedip (blink/pulse) border merah HANYA pada satu elemen target.
 * Secara otomatis membersihkan highlight sebelumnya sehingga tidak ada kolom lain yang ikut merah.
 * Secara otomatis menghapus highlight ketika pengguna mulai berinteraksi dengan elemen tersebut.
 */
export function highlightScreeningError(element: HTMLElement | null): void {
  if (!element || typeof document === "undefined") return;

  // Hapus seluruh highlight merah yang ada sebelumnya untuk memastikan HANYA satu kolom yang aktif
  clearScreeningErrorHighlights();

  // Abaikan jika elemen adalah status badge rujukan
  if (isReferralStatusBadge(element)) return;

  expandParentSectionIfNeeded(element);

  // Tentukan elemen target spesifik:
  // 1. Jika elemen adalah / di dalam ChoiceChipGroup, highlight group-nya, BUKAN satu tombol chip individu
  const choiceGroup =
    element.matches("[data-choice-chip-group], [role='group']")
      ? element
      : element.closest<HTMLElement>("[data-choice-chip-group], [role='group']");

  let targetElement: HTMLElement;
  if (choiceGroup) {
    targetElement = choiceGroup;
  } else if (
    element instanceof HTMLInputElement ||
    element instanceof HTMLTextAreaElement ||
    element instanceof HTMLSelectElement
  ) {
    targetElement = element;
  } else {
    targetElement =
      element.querySelector<HTMLElement>("input, textarea, select, [data-choice-chip-group], [role='group']") ??
      element;
  }

  targetElement.classList.add("field-error-pulse");

  // Hapus animasi pulse segera setelah pengguna berinteraksi / mengisi nilai
  const handleClear = () => {
    targetElement.classList.remove("field-error-pulse");
    targetElement.removeEventListener("input", handleClear);
    targetElement.removeEventListener("change", handleClear);
    targetElement.removeEventListener("focus", handleClear);
    targetElement.removeEventListener("click", handleClear);
  };

  targetElement.addEventListener("input", handleClear, { once: true });
  targetElement.addEventListener("change", handleClear, { once: true });
  targetElement.addEventListener("focus", handleClear, { once: true });
  targetElement.addEventListener("click", handleClear, { once: true });
}

/**
 * Menghapus seluruh animasi highlight berkedip merah di seluruh halaman form.
 */
export function clearScreeningErrorHighlights(): void {
  if (typeof document === "undefined") return;
  const elements = document.querySelectorAll(".field-error-pulse");
  elements.forEach((el) => el.classList.remove("field-error-pulse"));
}

/**
 * Melakukan navigasi cepat (smooth scroll) ke kolom yang belum diisi dan mengarahkan fokus kursor langsung.
 * @returns true jika elemen berhasil ditemukan dan difokuskan.
 */
export function scrollAndFocusScreeningError(element: HTMLElement | null): boolean {
  if (!element || typeof window === "undefined") return false;

  expandParentSectionIfNeeded(element);

  // Tentukan elemen spesifik yang bisa menerima fokus
  const focusable =
    element instanceof HTMLInputElement ||
      element instanceof HTMLTextAreaElement ||
      element instanceof HTMLSelectElement
      ? element
      : element.querySelector<HTMLElement>(
        "input:not([disabled]), textarea:not([disabled]), select:not([disabled]), button[role='checkbox']:not([disabled]), button:not([disabled])"
      ) ?? element;

  // Gulir halus ke tengah viewport
  focusable.scrollIntoView({ behavior: "smooth", block: "center" });

  // Arahkan fokus kursor
  setTimeout(() => {
    if (typeof focusable.focus === "function") {
      focusable.focus({ preventScroll: true });
    }
    if (
      focusable instanceof HTMLInputElement &&
      typeof focusable.select === "function" &&
      focusable.type !== "date"
    ) {
      focusable.select();
    }
    // Perbarui highlight pulse agar HANYA kolom ini yang berkedip merah
    highlightScreeningError(element);
  }, 150);

  return true;
}

export interface UnansweredQuestionItem {
  sectionTitle: string;
  sectionNumber: number;
  number: string;
  text: string;
  targetElement: HTMLElement;
  isFirstOverall?: boolean;
}

export interface UnansweredSectionGroup {
  sectionTitle: string;
  sectionNumber: number;
  questions: UnansweredQuestionItem[];
}

/**
 * Memindai seluruh section dan pertanyaan pada form skrining yang sedang aktif di DOM,
 * mengidentifikasi pertanyaan yang belum terjawab urut per baris dari nomor dan section paling awal.
 */
export function scanUnansweredScreeningQuestions(
  container?: HTMLElement | null
): UnansweredSectionGroup[] {
  if (typeof document === "undefined") return [];

  const root =
    container ??
    document.querySelector<HTMLElement>("article.screening-form-scope") ??
    document.querySelector<HTMLElement>(".screening-form-scope") ??
    document.body;

  // 1. Temukan seluruh elemen section form
  const sections = Array.from(
    root.querySelectorAll<HTMLElement>("section[data-section-title]")
  );

  const screeningSections = sections.filter((sec) => {
    const t = sec.getAttribute("data-section-title") || "";
    return /^section\s*\d+/i.test(t.trim());
  });

  // Urutkan section berdasarkan nomor section (Section 1, Section 2, ...)
  screeningSections.sort((a, b) => {
    const tA = a.getAttribute("data-section-title") || "";
    const tB = b.getAttribute("data-section-title") || "";
    const numA = parseInt(tA.match(/\d+/)?.[0] || "0", 10);
    const numB = parseInt(tB.match(/\d+/)?.[0] || "0", 10);
    return numA - numB;
  });

  const sectionGroups: UnansweredSectionGroup[] = [];

  for (const sec of screeningSections) {
    const sectionTitle = sec.getAttribute("data-section-title")?.trim() || "Section";
    const sectionNumber = parseInt(sectionTitle.match(/\d+/)?.[0] || "0", 10);

    const contentContainer = sec.querySelector<HTMLElement>("[id$='-content']") || sec;
    let fields = Array.from(contentContainer.querySelectorAll<HTMLElement>(".px-4.py-3"));
    if (fields.length === 0) {
      fields = Array.from(contentContainer.children) as HTMLElement[];
    }

    const unansweredQuestions: UnansweredQuestionItem[] = [];
    let lastSeenNumber = "";

    for (let i = 0; i < fields.length; i++) {
      const field = fields[i];
      if (!field) continue;

      // Lewati status badge rujukan atau kontainer info statis
      if (isReferralStatusBadge(field)) continue;

      const inputs = Array.from(
        field.querySelectorAll<HTMLInputElement>("input:not([type='hidden'])")
      );
      const textareas = Array.from(field.querySelectorAll<HTMLTextAreaElement>("textarea"));
      const selects = Array.from(field.querySelectorAll<HTMLSelectElement>("select"));
      const chipGroups = Array.from(
        field.querySelectorAll<HTMLElement>("[data-choice-chip-group], [role='group']")
      );
      const choiceChips = Array.from(
        field.querySelectorAll<HTMLButtonElement>(
          "button[data-choice-chip], button[role='checkbox']"
        )
      );
      const datepickerButtons = Array.from(
        field.querySelectorAll<HTMLElement>("div[role='button'][aria-haspopup='dialog']")
      );

      // Lewati jika tidak ada elemen interaktif
      if (
        inputs.length === 0 &&
        textareas.length === 0 &&
        selects.length === 0 &&
        choiceChips.length === 0 &&
        datepickerButtons.length === 0
      ) {
        continue;
      }

      // Lewati jika seluruh elemen interaktif berstatus disabled atau readOnly (misal data terkunci)
      const editableInputs = inputs.filter((inp) => !inp.disabled && !inp.readOnly);
      const editableTextareas = textareas.filter((ta) => !ta.disabled && !ta.readOnly);
      const editableSelects = selects.filter((sel) => !sel.disabled);
      const editableChips = choiceChips.filter((ch) => !ch.disabled);
      const editableDatepickers = datepickerButtons.filter(
        (btn) =>
          btn.getAttribute("tabindex") !== "-1" &&
          !btn.classList.contains("cursor-not-allowed")
      );

      if (
        editableInputs.length === 0 &&
        editableTextareas.length === 0 &&
        editableSelects.length === 0 &&
        editableChips.length === 0 &&
        editableDatepickers.length === 0
      ) {
        continue;
      }

      // Pengecekan apakah field bersifat opsional
      const fieldTextLower = (field.textContent || "").toLowerCase();
      const isFieldOptional =
        fieldTextLower.includes("(opsional)") ||
        editableInputs.some((inp) => (inp.placeholder || "").toLowerCase().includes("opsional")) ||
        editableTextareas.some((ta) =>
          (ta.placeholder || "").toLowerCase().includes("opsional")
        );

      // Ekstraksi nomor dan judul pertanyaan dari label/heading
      let qNum = "";
      let qText = "";

      const candidateLabels = Array.from(
        field.querySelectorAll<HTMLElement>(
          "label, span.font-medium, span.text-sm, h3, h4, p.font-medium, p.text-sm"
        )
      );

      for (const lbl of candidateLabels) {
        if (isReferralStatusBadge(lbl)) continue;
        const clone = lbl.cloneNode(true) as HTMLElement;
        clone
          .querySelectorAll(
            "input, button, select, textarea, svg, svg *, [data-choice-chip-group], [role='group'], .text-xs, .text-\\[10px\\], .text-muted-foreground"
          )
          .forEach((n) => n.remove());

        const raw = (clone.textContent || "").trim().replace(/\s+/g, " ");
        const match = raw.match(/^(\d+(?:\.\d+)*)\.?\s+(.+)$/);
        if (match) {
          qNum = match[1] || "";
          qText = match[2]?.trim() || "";
          break;
        } else if (!qText && raw.length > 2) {
          qText = raw;
        }
      }

      if (qNum) {
        lastSeenNumber = qNum;
      } else {
        qNum = lastSeenNumber || String(i + 1);
      }

      qText = qText.replace(/[:.]+$/, "").trim();
      qText = qText.replace(/^\((.+)\)$/, "$1").trim();
      if (!qText) {
        qText = `Pertanyaan ${qNum}`;
      }

      // Penanganan khusus jika field memuat input Sistole/Diastole dan Choice Chip Tekanan Darah sekaligus
      const tdGroup = field.querySelector<HTMLElement>("[data-choice-chip-group='Tekanan Darah'], [aria-label='Tekanan Darah']");
      if (tdGroup && editableChips.length > 0 && editableInputs.length > 0) {
        const isChipSelected = editableChips.some(
          (c) =>
            c.getAttribute("aria-checked") === "true" ||
            c.classList.contains("bg-gray-600") ||
            c.classList.contains("ring-2")
        );
        const hasFilledTensi = editableInputs.some((inp) => inp.value.trim() !== "");

        if (hasFilledTensi && !isChipSelected) {
          unansweredQuestions.push({
            sectionTitle,
            sectionNumber,
            number: "3",
            text: "Tekanan Darah",
            targetElement: tdGroup,
          });
          continue;
        }

        if (!hasFilledTensi) {
          const emptyInput = editableInputs.find((inp) => inp.value.trim() === "");
          unansweredQuestions.push({
            sectionTitle,
            sectionNumber,
            number: "2",
            text: "Sistole/Diastole",
            targetElement: emptyInput ?? editableInputs[0] ?? field,
          });
          continue;
        }

        // Jika hasFilledTensi && isChipSelected, field sudah lengkap terjawab
        continue;
      }

      // 1. Pengecekan Choice Chips
      if (editableChips.length > 0) {
        const isSelected = editableChips.some(
          (c) =>
            c.getAttribute("aria-checked") === "true" ||
            c.classList.contains("bg-gray-600") ||
            c.classList.contains("ring-2")
        );

        if (!isSelected) {
          const target = chipGroups[0] ?? editableChips[0] ?? field;
          unansweredQuestions.push({
            sectionTitle,
            sectionNumber,
            number: qNum,
            text: qText,
            targetElement: target,
          });
          continue;
        }

        // Jika chip terpilih, periksa apakah ada input teks kondisional turunan yang wajib diisi
        const visibleConditionalInputs = [...editableInputs, ...editableTextareas].filter((el) => {
          return el.offsetParent !== null;
        });

        let condUnanswered = false;
        for (const condInput of visibleConditionalInputs) {
          if (condInput.value.trim() === "") {
            let subText =
              condInput.placeholder || condInput.getAttribute("aria-label") || qText;
            subText = subText
              .replace(/^(tulis|masukkan|sebutkan)\s+/i, "")
              .replace(/^(rujukan|edukasi)\s+yang\s+diberikan\.\.\./i, "$1")
              .trim();
            subText = subText.charAt(0).toUpperCase() + subText.slice(1);
            unansweredQuestions.push({
              sectionTitle,
              sectionNumber,
              number: qNum,
              text: subText || qText,
              targetElement: condInput,
            });
            condUnanswered = true;
            break;
          }
        }
        if (condUnanswered) continue;
      }

      // 2. Pengecekan Input Teks / Angka / Tanggal / Textarea
      if (
        editableChips.length === 0 &&
        (editableInputs.length > 0 || editableTextareas.length > 0)
      ) {
        if (isFieldOptional) continue;

        let emptyInput: HTMLElement | null = null;
        for (const inp of [...editableInputs, ...editableTextareas]) {
          if (
            typeof HTMLInputElement !== "undefined" &&
            inp instanceof HTMLInputElement &&
            (inp.type === "checkbox" || inp.type === "radio")
          ) {
            if (!inp.checked) emptyInput = inp;
          } else {
            if (inp.value.trim() === "") {
              emptyInput = inp;
              break;
            }
          }
        }

        if (emptyInput) {
          unansweredQuestions.push({
            sectionTitle,
            sectionNumber,
            number: qNum,
            text: qText,
            targetElement: emptyInput,
          });
          continue;
        }
      }

      // 3. Pengecekan Dropdown Select
      if (editableSelects.length > 0) {
        if (isFieldOptional) continue;
        const emptySelect = editableSelects.find(
          (sel) =>
            sel.value === "" || (sel.selectedIndex <= 0 && sel.options[0]?.value === "")
        );
        if (emptySelect) {
          unansweredQuestions.push({
            sectionTitle,
            sectionNumber,
            number: qNum,
            text: qText,
            targetElement: emptySelect,
          });
          continue;
        }
      }

      // 4. Pengecekan DatepickerDMY
      if (editableDatepickers.length > 0) {
        if (isFieldOptional) continue;
        const emptyDatepicker = editableDatepickers.find(
          (dp) => !dp.querySelector("span.text-gray-900")
        );
        if (emptyDatepicker) {
          unansweredQuestions.push({
            sectionTitle,
            sectionNumber,
            number: qNum,
            text: qText,
            targetElement: emptyDatepicker,
          });
          continue;
        }
      }
    }

    if (unansweredQuestions.length > 0) {
      sectionGroups.push({
        sectionTitle,
        sectionNumber,
        questions: unansweredQuestions,
      });
    }
  }

  // Tandai pertanyaan paling awal secara keseluruhan dengan isFirstOverall = true
  let firstMarked = false;
  for (const group of sectionGroups) {
    for (const q of group.questions) {
      if (!firstMarked) {
        q.isFirstOverall = true;
        firstMarked = true;
      } else {
        q.isFirstOverall = false;
      }
    }
  }

  return sectionGroups;
}
