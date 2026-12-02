
"use strict";

/* =========================================================
   GENZ DICTIONARY
   Main application engine
   ========================================================= */

const CONFIG = {
  entriesFile: "data/entries.json",
  categoriesFile: "data/categories.json",
  entriesPerPage: 12,
  cacheName: "genz-dictionary-v1"
};

const state = {
  entries: [],
  categories: [],
  filteredEntries: [],
  currentPage: 1,
  search: "",
  category: "all",
  level: "all",
  usage: "all",
  region: "all"
};

const elements = {
  connectionState: document.getElementById("connectionState"),
  installButton: document.getElementById("installButton"),
  searchInput: document.getElementById("searchInput"),
  clearSearch: document.getElementById("clearSearch"),
  categoryFilter: document.getElementById("categoryFilter"),
  levelFilter: document.getElementById("levelFilter"),
  usageFilter: document.getElementById("usageFilter"),
  regionFilter: document.getElementById("regionFilter"),
  resetFilters: document.getElementById("resetFilters"),
  resultCount: document.getElementById("resultCount"),
  statusMessage: document.getElementById("statusMessage"),
  entriesGrid: document.getElementById("entriesGrid"),
  pagination: document.getElementById("pagination"),
  entryDialog: document.getElementById("entryDialog"),
  dialogContent: document.getElementById("dialogContent"),
  closeDialog: document.getElementById("closeDialog"),
  datasetVersion: document.getElementById("datasetVersion")
};

let installPrompt = null;

/* -------------------------
   General helpers
------------------------- */

function asArray(value) {
  if (Array.isArray(value)) return value;
  if (value === undefined || value === null || value === "") return [];
  return [value];
}

function normalise(value) {
  return String(value ?? "").trim().toLowerCase();
}

function unique(values) {
  return [...new Set(values.filter(Boolean))];
}

function escapeHTML(value) {
  return String(value ?? "").replace(/[&<>"']/g, character => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#039;"
  })[character]);
}

function getCategories(entry) {
  return asArray(entry.categories ?? entry.languageCategories);
}

function getLevel(entry) {
  return entry.level ?? "Unclassified";
}

function getStatus(entry) {
  return entry.reviewStatus ?? entry.status ?? "Unreviewed";
}

function getOrigin(entry) {
  return entry.origin ?? {};
}

function getGuidance(entry) {
  return entry.guidance ?? {};
}

function showStatus(message, isError = false) {
  if (!elements.statusMessage) return;

  elements.statusMessage.textContent = message;
  elements.statusMessage.dataset.state = isError ? "error" : "normal";
}

/* -------------------------
   Data loading
------------------------- */

async function loadJSON(path) {
  const response = await fetch(path, { cache: "no-cache" });

  if (!response.ok) {
    throw new Error(`Could not load ${path} (${response.status}).`);
  }

  return response.json();
}

async function initialise() {
  try {
    showStatus("Loading the dictionary...");

    const [entriesData, categoriesData] = await Promise.all([
      loadJSON(CONFIG.entriesFile),
      loadJSON(CONFIG.categoriesFile).catch(() => [])
    ]);

    const entries = Array.isArray(entriesData)
      ? entriesData
      : entriesData.entries;

    if (!Array.isArray(entries)) {
      throw new Error("The entries file must contain an entries array.");
    }

    state.entries = entries.filter(entry =>
      entry &&
      typeof entry.term === "string" &&
      typeof entry.definition === "string"
    );

    state.categories = Array.isArray(categoriesData)
      ? categoriesData
      : categoriesData.categories ?? [];

    if (elements.datasetVersion) {
      elements.datasetVersion.textContent =
        entriesData.version ?? "Initial release";
    }

    populateFilters();
    updateResults();

    showStatus(
      state.entries.length
        ? "Dictionary loaded successfully."
        : "The dictionary is ready, but no entries have been added yet."
    );

  } catch (error) {
    console.error("GENZ Dictionary:", error);

    showStatus(
      "The dictionary could not load. Check that data/entries.json and data/categories.json exist and contain valid JSON.",
      true
    );

    if (elements.entriesGrid) {
      elements.entriesGrid.innerHTML =
        '<p class="empty-state">Dictionary data is currently unavailable.</p>';
    }
  }
}

/* -------------------------
   Filter preparation
------------------------- */

function addOptions(select, values, placeholder) {
  if (!select) return;

  select.innerHTML = "";

  const defaultOption = document.createElement("option");
  defaultOption.value = "all";
  defaultOption.textContent = placeholder;
  select.appendChild(defaultOption);

  values.forEach(value => {
    const option = document.createElement("option");
    option.value = value;
    option.textContent = value;
    select.appendChild(option);
  });
}

function populateFilters() {
  const categories = unique([
    ...state.categories.map(category =>
      typeof category === "string" ? category : category.name
    ),
    ...state.entries.flatMap(getCategories)
  ]).sort();

  const levels = unique(state.entries.map(getLevel)).sort();

  const usages = unique(
    state.entries.flatMap(entry => asArray(entry.usageCategories))
  ).sort();

  const regions = unique(
    state.entries.flatMap(entry => asArray(entry.regions))
  ).sort();

  addOptions(elements.categoryFilter, categories, "All categories");
  addOptions(elements.levelFilter, levels, "All levels");
  addOptions(elements.usageFilter, usages, "All usage types");
  addOptions(elements.regionFilter, regions, "All regions");
}

/* -------------------------
   Searching and filtering
------------------------- */

function entryMatchesSearch(entry, query) {
  if (!query) return true;

  const searchable = [
    entry.term,
    entry.definition,
    entry.partOfSpeech,
    entry.pronunciation,
    entry.context,
    entry.origin?.description,
    ...asArray(entry.examples),
    ...asArray(entry.synonyms),
    ...asArray(entry.antonyms),
    ...getCategories(entry),
    ...asArray(entry.regions),
    ...asArray(entry.generation),
    ...asArray(entry.usageCategories)
  ].join(" ");

  return normalise(searchable).includes(query);
}

function updateResults() {
  const query = normalise(state.search);

  state.filteredEntries = state.entries.filter(entry => {
    const matchesSearch = entryMatchesSearch(entry, query);

    const matchesCategory =
      state.category === "all" ||
      getCategories(entry).some(item =>
        normalise(item) === normalise(state.category)
      );

    const matchesLevel =
      state.level === "all" ||
      normalise(getLevel(entry)) === normalise(state.level);

    const matchesUsage =
      state.usage === "all" ||
      asArray(entry.usageCategories).some(item =>
        normalise(item) === normalise(state.usage)
      );

    const matchesRegion =
      state.region === "all" ||
      asArray(entry.regions).some(item =>
        normalise(item) === normalise(state.region)
      );

    return (
      matchesSearch &&
      matchesCategory &&
      matchesLevel &&
      matchesUsage &&
      matchesRegion
    );
  });

  state.filteredEntries.sort((a, b) =>
    a.term.localeCompare(b.term)
  );

  state.currentPage = 1;
  renderEntries();
}

/* -------------------------
   Entry cards
------------------------- */

function createEntryCard(entry, index) {
  const card = document.createElement("article");
  card.className = "entry-card";

  const categories = getCategories(entry);
  const regions = asArray(entry.regions);

  card.innerHTML = `
    <div class="entry-card-top">
      <span class="entry-number">${escapeHTML(entry.id ?? `ENTRY-${index + 1}`)}</span>
      <span class="entry-status">${escapeHTML(getStatus(entry))}</span>
    </div>

    <h3>${escapeHTML(entry.term)}</h3>

    ${entry.partOfSpeech
      ? `<p class="part-of-speech">${escapeHTML(entry.partOfSpeech)}</p>`
      : ""}

    <p class="entry-definition">${escapeHTML(entry.definition)}</p>

    <div class="entry-tags">
      ${categories.slice(0, 3).map(category =>
        `<span>${escapeHTML(category)}</span>`
      ).join("")}
    </div>

    <div class="entry-card-bottom">
      <span>${escapeHTML(regions.slice(0, 2).join(", ") || "Global")}</span>
      <button type="button" class="entry-open">Explore entry</button>
    </div>
  `;

  card.querySelector(".entry-open").addEventListener("click", () => {
    openEntry(entry);
  });

  return card;
}

function renderEntries() {
  if (!elements.entriesGrid) return;

  const total = state.filteredEntries.length;
  const totalPages = Math.max(
    1,
    Math.ceil(total / CONFIG.entriesPerPage)
  );

  state.currentPage = Math.min(state.currentPage, totalPages);

  const start = (state.currentPage - 1) * CONFIG.entriesPerPage;
  const pageEntries = state.filteredEntries.slice(
    start,
    start + CONFIG.entriesPerPage
  );

  elements.entriesGrid.innerHTML = "";

  if (elements.resultCount) {
    elements.resultCount.textContent =
      `${total} ${total === 1 ? "entry" : "entries"} found`;
  }

  if (!pageEntries.length) {
    elements.entriesGrid.innerHTML =
      '<p class="empty-state">No matching entries found. Try another search or filter.</p>';
  } else {
    pageEntries.forEach((entry, index) => {
      elements.entriesGrid.appendChild(
        createEntryCard(entry, start + index)
      );
    });
  }

  renderPagination(totalPages);
}

/* -------------------------
   Pagination
------------------------- */

function renderPagination(totalPages) {
  if (!elements.pagination) return;

  elements.pagination.innerHTML = "";

  if (totalPages <= 1) return;

  const previous = document.createElement("button");
  previous.type = "button";
  previous.textContent = "Previous";
  previous.disabled = state.currentPage === 1;
  previous.addEventListener("click", () => changePage(-1));

  const pageLabel = document.createElement("span");
  pageLabel.textContent =
    `Page ${state.currentPage} of ${totalPages}`;

  const next = document.createElement("button");
  next.type = "button";
  next.textContent = "Next";
  next.disabled = state.currentPage === totalPages;
  next.addEventListener("click", () => changePage(1));

  elements.pagination.append(previous, pageLabel, next);
}

function changePage(direction) {
  const totalPages = Math.max(
    1,
    Math.ceil(state.filteredEntries.length / CONFIG.entriesPerPage)
  );

  state.currentPage = Math.max(
    1,
    Math.min(totalPages, state.currentPage + direction)
  );

  renderEntries();
}

/* -------------------------
   Full entry details
------------------------- */

function renderList(items) {
  const values = asArray(items);

  if (!values.length) {
    return "<p>Not available in this entry.</p>";
  }

  return `<ul>${values.map(item =>
    `<li>${escapeHTML(item)}</li>`
  ).join("")}</ul>`;
}

function openEntry(entry) {
  if (!elements.entryDialog || !elements.dialogContent) return;

  const origin = getOrigin(entry);
  const guidance = getGuidance(entry);

  const examples = renderList(entry.examples);
  const synonyms = renderList(entry.synonyms);
  const antonyms = renderList(entry.antonyms);
  const generations = renderList(entry.generation);
  const categories = renderList(getCategories(entry));
  const regions = renderList(entry.regions);
  const alternatives = renderList(guidance.alternatives);

  elements.dialogContent.innerHTML = `
    <div class="dialog-entry">
      <p class="entry-number">${escapeHTML(entry.id ?? "Dictionary entry")}</p>

      <h2>${escapeHTML(entry.term)}</h2>

      ${entry.partOfSpeech
        ? `<p><strong>Part of speech:</strong> ${escapeHTML(entry.partOfSpeech)}</p>`
        : ""}

      ${entry.pronunciation
        ? `<p><strong>Pronunciation:</strong> ${escapeHTML(entry.pronunciation)}</p>`
        : ""}

      <section>
        <h3>Definition</h3>
        <p>${escapeHTML(entry.definition)}</p>
      </section>

      <section>
        <h3>Example usage</h3>
        ${examples}
      </section>

      <section>
        <h3>Categories</h3>
        ${categories}
      </section>

      <section>
        <h3>Regions</h3>
        ${regions}
      </section>

      <section>
        <h3>Generations</h3>
        ${generations}
      </section>

      <section>
        <h3>Usage context</h3>
        <p>${escapeHTML(entry.context ?? "No additional context supplied.")}</p>
      </section>

      <section>
        <h3>Synonyms and related expressions</h3>
        ${synonyms}
      </section>

      <section>
        <h3>Antonyms</h3>
        ${antonyms}
      </section>

      <section>
        <h3>Origin and etymology</h3>
        <p>${escapeHTML(origin.description ?? entry.origin ?? "Origin not established.")}</p>
        <p><strong>Confidence:</strong> ${escapeHTML(origin.confidence ?? "Unknown")}</p>
      </section>

      <section>
        <h3>Usage guidance</h3>
        <p>${escapeHTML(guidance.sensitivity ?? "No special sensitivity note recorded.")}</p>
        ${guidance.faithBased
          ? `<p><strong>Faith-based note:</strong> ${escapeHTML(guidance.faithBased)}</p>`
          : ""}
        ${guidance.alternatives
          ? `<h4>Possible alternatives</h4>${alternatives}`
          : ""}
      </section>

      <section>
        <h3>Editorial status</h3>
        <p>${escapeHTML(getStatus(entry))}</p>
      </section>
    </div>
  `;

  if (!elements.entryDialog.open) {
    elements.entryDialog.showModal();
  }
}

/* -------------------------
   Event listeners
------------------------- */

function setupEvents() {
  elements.searchInput?.addEventListener("input", event => {
    state.search = event.target.value;
    updateResults();
  });

  elements.clearSearch?.addEventListener("click", () => {
    if (elements.searchInput) {
      elements.searchInput.value = "";
    }

    state.search = "";
    updateResults();
    elements.searchInput?.focus();
  });

  elements.categoryFilter?.addEventListener("change", event => {
    state.category = event.target.value;
    updateResults();
  });

  elements.levelFilter?.addEventListener("change", event => {
    state.level = event.target.value;
    updateResults();
  });

  elements.usageFilter?.addEventListener("change", event => {
    state.usage = event.target.value;
    updateResults();
  });

  elements.regionFilter?.addEventListener("change", event => {
    state.region = event.target.value;
    updateResults();
  });

  elements.resetFilters?.addEventListener("click", () => {
    state.search = "";
    state.category = "all";
    state.level = "all";
    state.usage = "all";
    state.region = "all";

    if (elements.searchInput) elements.searchInput.value = "";
    if (elements.categoryFilter) elements.categoryFilter.value = "all";
    if (elements.levelFilter) elements.levelFilter.value = "all";
    if (elements.usageFilter) elements.usageFilter.value = "all";
    if (elements.regionFilter) elements.regionFilter.value = "all";

    updateResults();
  });

  elements.closeDialog?.addEventListener("click", () => {
    elements.entryDialog?.close();
  });

  elements.entryDialog?.addEventListener("click", event => {
    if (event.target === elements.entryDialog) {
      elements.entryDialog.close();
    }
  });

  window.addEventListener("online", updateConnectionState);
  window.addEventListener("offline", updateConnectionState);

  window.addEventListener("beforeinstallprompt", event => {
    event.preventDefault();
    installPrompt = event;

    if (elements.installButton) {
      elements.installButton.hidden = false;
    }
  });

  elements.installButton?.addEventListener("click", async () => {
    if (!installPrompt) return;

    installPrompt.prompt();
    await installPrompt.userChoice;
    installPrompt = null;

    elements.installButton.hidden = true;
  });
}

/* -------------------------
   Connection and offline mode
------------------------- */

function updateConnectionState() {
  if (!elements.connectionState) return;

  const online = navigator.onLine;

  elements.connectionState.textContent =
    online ? "Online" : "Offline";

  elements.connectionState.dataset.state =
    online ? "online" : "offline";
}

async function registerServiceWorker() {
  if (!("serviceWorker" in navigator)) return;

  try {
    await navigator.serviceWorker.register("./service-worker.js");
  } catch (error) {
    console.warn("Service worker registration failed:", error);
  }
}

/* -------------------------
   Start application
------------------------- */

setupEvents();
updateConnectionState();
initialise();
registerServiceWorker();
