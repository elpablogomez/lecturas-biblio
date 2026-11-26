const state = {
  data: null,
  query: "",
  sectionId: "all",
  chapterNumber: null,
  chapterFilter: "",
};

const els = {
  subtitle: document.getElementById("site-subtitle"),
  notesBox: document.getElementById("edition-notes"),
  notesContent: document.getElementById("edition-notes-content"),
  btnInfo: document.getElementById("btn-info"),
  btnTheme: document.getElementById("btn-theme"),
  themeIcon: document.getElementById("theme-icon"),
  btnChaptersMobile: document.getElementById("btn-chapters-mobile"),
  sidebar: document.getElementById("chapters-sidebar"),
  chaptersList: document.getElementById("chapters-list"),
  chapterSearch: document.getElementById("chapter-search"),
  btnClearChapter: document.getElementById("btn-clear-chapter"),
  searchInput: document.getElementById("search-input"),
  btnClearSearch: document.getElementById("btn-clear-search"),
  sectionPills: document.getElementById("section-pills"),
  resultsStatus: document.getElementById("results-status"),
  btnResetAll: document.getElementById("btn-reset-all"),
  chapterBanner: document.getElementById("active-chapter-banner"),
  bannerChNum: document.getElementById("banner-ch-num"),
  bannerChTitle: document.getElementById("banner-ch-title"),
  btnBannerClear: document.getElementById("btn-banner-clear"),
  entriesGrid: document.getElementById("entries-grid"),
  emptyState: document.getElementById("empty-state"),
  btnEmptyReset: document.getElementById("btn-empty-reset"),
  btnBackTop: document.getElementById("btn-back-top"),
};

function normalize(text) {
  return (text || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
}

function escapeHtml(str) {
  return String(str)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function initTheme() {
  const saved = localStorage.getItem("warburton-theme");
  const prefersDark = window.matchMedia("(prefers-color-scheme: dark)").matches;
  const theme = saved || (prefersDark ? "dark" : "light");
  applyTheme(theme);
}

function applyTheme(theme) {
  document.documentElement.setAttribute("data-theme", theme);
  els.themeIcon.textContent = theme === "dark" ? "☀" : "☾";
  localStorage.setItem("warburton-theme", theme);
}

function syncUrl() {
  const params = new URLSearchParams();
  if (state.chapterNumber !== null) params.set("cap", String(state.chapterNumber));
  if (state.sectionId !== "all") params.set("sec", state.sectionId);
  if (state.query.trim()) params.set("q", state.query.trim());
  const qs = params.toString();
  const nextUrl = qs ? `${location.pathname}?${qs}` : location.pathname;
  history.replaceState(null, "", nextUrl);
}

function readUrlParams() {
  const params = new URLSearchParams(location.search);
  const cap = Number(params.get("cap"));
  if (Number.isInteger(cap) && cap >= 1 && cap <= 40) {
    state.chapterNumber = cap;
  }
  const sec = params.get("sec");
  if (sec) state.sectionId = sec;
  const q = params.get("q");
  if (q) {
    state.query = q;
    els.searchInput.value = q;
  }
}

function renderNotes() {
  const { meta } = state.data;
  els.subtitle.textContent = `${meta.subtitle} · ${meta.totalEntries} fichas · ${meta.totalChapters} capítulos`;

  els.notesContent.innerHTML = meta.notes
    .map((note) => {
      const linksHtml = (note.links || [])
        .map(
          (l) =>
            ` <a href="${escapeHtml(l.url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(l.label)} ↗</a>`
        )
        .join(" · ");
      return `<p>${escapeHtml(note.text)}${linksHtml}</p>`;
    })
    .join("");
}

function renderSections() {
  const counts = new Map();
  for (const entry of state.data.entries) {
    counts.set(entry.sectionId, (counts.get(entry.sectionId) || 0) + 1);
  }

  const pills = [
    { id: "all", label: `Todas (${state.data.entries.length})` },
    ...state.data.sections.map((s) => ({
      id: s.id,
      label: `${s.title} (${s.range})`,
    })),
  ];

  els.sectionPills.innerHTML = pills
    .map(
      (p) =>
        `<button class="pill${state.sectionId === p.id ? " active" : ""}" type="button" data-section="${escapeHtml(
          p.id
        )}" role="tab" aria-selected="${state.sectionId === p.id}">${escapeHtml(p.label)}</button>`
    )
    .join("");
}

function renderChapters() {
  const q = normalize(state.chapterFilter);
  const items = state.data.chapters.filter((ch) => {
    if (!q) return true;
    return normalize(`${ch.number} ${ch.title}`).includes(q);
  });

  els.btnClearChapter.hidden = state.chapterNumber === null;

  els.chaptersList.innerHTML = items
    .map((ch) => {
      const active = state.chapterNumber === ch.number;
      return `
        <li>
          <button class="chapter-btn${active ? " active" : ""}" type="button" data-chapter="${ch.number}">
            <span class="ch-num">${String(ch.number).padStart(2, "0")}</span>
            <span>${escapeHtml(ch.title)}</span>
            <span class="ch-count" title="Fichas vinculadas">${ch.entryIds.length}</span>
          </button>
        </li>
      `;
    })
    .join("");
}

function getFilteredEntries() {
  const q = normalize(state.query.trim());
  const selectedChapter =
    state.chapterNumber !== null
      ? state.data.chapters.find((c) => c.number === state.chapterNumber)
      : null;
  const chapterEntrySet = selectedChapter ? new Set(selectedChapter.entryIds) : null;

  return state.data.entries.filter((entry) => {
    if (state.sectionId !== "all" && entry.sectionId !== state.sectionId) {
      return false;
    }
    if (chapterEntrySet && !chapterEntrySet.has(entry.id)) {
      return false;
    }
    if (!q) return true;

    const haystack = normalize(
      [
        entry.id,
        entry.title,
        entry.author,
        entry.chaptersLabel,
        entry.citation,
        entry.note,
        ...(entry.links || []).map((l) => l.label),
      ].join(" ")
    );
    return haystack.includes(q);
  });
}

function renderEntries() {
  const sectionTitles = Object.fromEntries(state.data.sections.map((s) => [s.id, s.title]));
  const filtered = getFilteredEntries();

  const hasFilters =
    state.query.trim() !== "" || state.sectionId !== "all" || state.chapterNumber !== null;

  els.btnClearSearch.hidden = state.query === "";
  els.btnResetAll.hidden = !hasFilters;
  els.resultsStatus.textContent = `Mostrando ${filtered.length} de ${state.data.entries.length} fichas`;

  if (state.chapterNumber !== null) {
    const ch = state.data.chapters.find((c) => c.number === state.chapterNumber);
    if (ch) {
      els.bannerChNum.textContent = `Capítulo ${ch.number}`;
      els.bannerChTitle.textContent = ch.title;
      els.chapterBanner.hidden = false;
    }
  } else {
    els.chapterBanner.hidden = true;
  }

  if (filtered.length === 0) {
    els.entriesGrid.innerHTML = "";
    els.emptyState.hidden = false;
    return;
  }

  els.emptyState.hidden = true;
  els.entriesGrid.innerHTML = filtered
    .map((entry) => {
      const chaptersHtml = (entry.chapters || [])
        .map(
          (ch) =>
            `<button class="ch-chip" type="button" data-jump-chapter="${ch}" title="Filtrar por capítulo ${ch}">Cap. ${ch}</button>`
        )
        .join("");

      const linksHtml = (entry.links || [])
        .map(
          (l) =>
            `<a class="ext-link" href="${escapeHtml(l.url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(
              l.label
            )} ↗</a>`
        )
        .join("");

      return `
        <article class="entry-card" id="ficha-${entry.id}">
          <div class="entry-top">
            <span class="entry-id">Ficha #${entry.id}</span>
            <span class="entry-section-tag">${escapeHtml(sectionTitles[entry.sectionId] || "")}</span>
          </div>
          <h3 class="entry-title">${escapeHtml(entry.title)}</h3>
          <div class="entry-meta">
            <span class="entry-author">${escapeHtml(entry.author)}</span>
            <div class="entry-chapters">${chaptersHtml}</div>
          </div>
          <p class="entry-citation">${escapeHtml(entry.citation)}</p>
          ${entry.note ? `<p class="entry-note">${escapeHtml(entry.note)}</p>` : ""}
          <div class="entry-footer">
            <div class="entry-links">${linksHtml}</div>
            <button class="copy-btn" type="button" data-copy-id="${entry.id}" title="Copiar referencia">Copiar cita</button>
          </div>
        </article>
      `;
    })
    .join("");
}

function renderAll() {
  renderSections();
  renderChapters();
  renderEntries();
  syncUrl();
}

function resetFilters() {
  state.query = "";
  state.sectionId = "all";
  state.chapterNumber = null;
  els.searchInput.value = "";
  renderAll();
}

function selectChapter(num) {
  state.chapterNumber = state.chapterNumber === num ? null : num;
  if (window.innerWidth <= 960) {
    els.sidebar.classList.remove("open");
    els.btnChaptersMobile.setAttribute("aria-expanded", "false");
  }
  renderAll();
  window.scrollTo({ top: 0, behavior: "smooth" });
}

function bindEvents() {
  els.btnTheme.addEventListener("click", () => {
    const current = document.documentElement.getAttribute("data-theme");
    applyTheme(current === "dark" ? "light" : "dark");
  });

  els.btnInfo.addEventListener("click", () => {
    const nextHidden = !els.notesBox.hidden;
    els.notesBox.hidden = nextHidden;
    els.btnInfo.setAttribute("aria-expanded", String(!nextHidden));
  });

  els.btnChaptersMobile.addEventListener("click", () => {
    const isOpen = els.sidebar.classList.toggle("open");
    els.btnChaptersMobile.setAttribute("aria-expanded", String(isOpen));
  });

  els.searchInput.addEventListener("input", (e) => {
    state.query = e.target.value;
    renderEntries();
    syncUrl();
  });

  els.btnClearSearch.addEventListener("click", () => {
    state.query = "";
    els.searchInput.value = "";
    els.searchInput.focus();
    renderEntries();
    syncUrl();
  });

  els.chapterSearch.addEventListener("input", (e) => {
    state.chapterFilter = e.target.value;
    renderChapters();
  });

  els.sectionPills.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-section]");
    if (!btn) return;
    state.sectionId = btn.dataset.section;
    renderAll();
  });

  els.chaptersList.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-chapter]");
    if (!btn) return;
    selectChapter(Number(btn.dataset.chapter));
  });

  els.entriesGrid.addEventListener("click", async (e) => {
    const chBtn = e.target.closest("[data-jump-chapter]");
    if (chBtn) {
      selectChapter(Number(chBtn.dataset.jumpChapter));
      return;
    }

    const copyBtn = e.target.closest("[data-copy-id]");
    if (copyBtn) {
      const id = Number(copyBtn.dataset.copyId);
      const entry = state.data.entries.find((item) => item.id === id);
      if (!entry) return;
      const text = `${entry.author}. ${entry.title}. ${entry.citation}`;
      try {
        await navigator.clipboard.writeText(text);
        copyBtn.textContent = "Copiado ✓";
        setTimeout(() => {
          copyBtn.textContent = "Copiar cita";
        }, 1600);
      } catch {
        copyBtn.textContent = "Sin permiso";
      }
    }
  });

  els.btnClearChapter.addEventListener("click", () => {
    state.chapterNumber = null;
    renderAll();
  });

  els.btnBannerClear.addEventListener("click", () => {
    state.chapterNumber = null;
    renderAll();
  });

  els.btnResetAll.addEventListener("click", resetFilters);
  els.btnEmptyReset.addEventListener("click", resetFilters);

  document.addEventListener("keydown", (e) => {
    if (e.key === "/" && document.activeElement !== els.searchInput && document.activeElement !== els.chapterSearch) {
      e.preventDefault();
      els.searchInput.focus();
    }
  });

  window.addEventListener("scroll", () => {
    els.btnBackTop.hidden = window.scrollY < 450;
  });

  els.btnBackTop.addEventListener("click", () => {
    window.scrollTo({ top: 0, behavior: "smooth" });
  });
}

async function init() {
  initTheme();
  bindEvents();
  try {
    const res = await fetch("data.json");
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    state.data = await res.json();
    readUrlParams();
    renderNotes();
    renderAll();
  } catch (err) {
    els.entriesGrid.innerHTML = `<div class="empty-state"><p>Error al cargar <code>data.json</code>: ${escapeHtml(
      err.message
    )}</p></div>`;
  }
}

init();
