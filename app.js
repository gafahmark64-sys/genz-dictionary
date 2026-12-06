
"use strict";

/* =========================================
   GENZ DICTIONARY — APPLICATION ENGINE
   ========================================= */

const CONFIG = {
  entriesFile: "data/entries.json",
  categoriesFile: "data/categories.json",
  entriesPerPage: 12,
  cacheName: "genz-dictionary-v1",
  historyKey: "genz_dictionary_history_v1",
  savedKey: "genz_dictionary_saved_v1",
  maximumHistory: 200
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
  region: "all",
  history: [],
  saved: [],
  currentEntry: null,
  activeTab: "dictionary"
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
  dialogActions: document.getElementById("dialogActions"),
  closeDialog: document.getElementById("closeDialog"),

  dictionaryTab: document.getElementById("dictionaryTab"),
  historyTab: document.getElementById("historyTab"),
  savedTab: document.getElementById("savedTab"),

  dictionaryPanel: document.getElementById("dictionaryPanel"),
  historyPanel: document.getElementById("historyPanel"),
  savedPanel: document.getElementById("savedPanel"),

  historyCount: document.getElementById("historyCount"),
  savedCount: document.getElementById("savedCount"),

  historyList: document.getElementById("historyList"),
  savedList: document.getElementById("savedList"),

  clearHistory: document.getElementById("clearHistory"),
  clearSaved: document.getElementById("clearSaved"),

  datasetVersion: document.getElementById("datasetVersion")
};

let deferredInstallPrompt = null;


/* =========================================
   GENERAL HELPERS
   ========================================= */

function asArray(value) {
  if (Array.isArray(value)) return value;
  if (value === null || value === undefined || value === "") return [];
  return [value];
}

function normalise(value) {
  return String(value ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

function unique(values) {
  return [...new Set(values.filter(Boolean))];
}

function escapeHTML(value) {
  return String(value ?? "").replace(/[&<>"']/g, character => {
    const entities = {
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#039;"
    };

    return entities[character];
  });
}

function showStatus(message, isError = false) {
  if (!elements.statusMessage) return;

  elements.statusMessage.textContent = message;
  elements.statusMessage.style.color = isError
    ? "#d9a2a2"
    : "#e4cb91";
}

function getCategories(entry) {
  return asArray(entry.categories)
    .map(item => typeof item === "object" ? item.name : item)
    .filter(Boolean);
}

function getLevel(entry) {
  return entry.level || "Unspecified";
}

function getStatus(entry) {
  return entry.reviewStatus || "Unspecified";
}

function getOrigin(entry) {
  return entry.origin || {};
}

function getGuidance(entry) {
  return entry.guidance || {};
}

function getEntryById(id) {
  return state.entries.find(entry => entry.id === id);
}

function getEntryTerm(entry) {
  return entry?.term || "Untitled entry";
}

function renderList(items) {
  const values = asArray(items)
    .map(item => {
      if (typeof item === "object" && item !== null) {
        return item.term || item.text || item.name || item.description || "";
      }

      return item;
    })
    .filter(Boolean);

  if (!values.length) {
    return "<p>Not provided.</p>";
  }

  return `
    <ul>
      ${values.map(value => `<li>${escapeHTML(value)}</li>`).join("")}
    </ul>
  `;
}


/* =========================================
   LOCAL STORAGE
   ========================================= */

function readLocalList(key) {
  try {
    const stored = JSON.parse(localStorage.getItem(key) || "[]");

    return Array.isArray(stored)
      ? stored.filter(item => typeof item === "string")
      : [];
  } catch (error) {
    console.warn("Could not read local collection:", error);
    return [];
  }
}

function writeLocalList(key, values) {
  try {
    localStorage.setItem(key, JSON.stringify(values));
    return true;
  } catch (error) {
    console.warn("Could not save local collection:", error);
    showStatus(
      "Your browser could not save this change. Check available device storage.",
      true
    );
    return false;
  }
}

function loadPersonalCollections() {
  state.history = readLocalList(CONFIG.historyKey);
  state.saved = readLocalList(CONFIG.savedKey);

  state.history = unique(
    state.history.filter(id => getEntryById(id))
  );

  state.saved = unique(
    state.saved.filter(id => getEntryById(id))
  );

  writeLocalList(CONFIG.historyKey, state.history);
  writeLocalList(CONFIG.savedKey, state.saved);

  renderPersonalCollections();
}

function addToHistory(entry) {
  if (!entry?.id) return;

  state.history = [
    entry.id,
    ...state.history.filter(id => id !== entry.id)
  ].slice(0, CONFIG.maximumHistory);

  writeLocalList(CONFIG.historyKey, state.history);
  renderPersonalCollections();
}

function addToSaved(entry) {
  if (!entry?.id) return;

  if (state.saved.includes(entry.id)) {
    showStatus("This word is already in your Saved Words.");
    return;
  }

  state.saved.unshift(entry.id);

  writeLocalList(CONFIG.savedKey, state.saved);
  renderPersonalCollections();

  showStatus("Word added to Saved Words.");
}

function removeFromHistory(id) {
  state.history = state.history.filter(item => item !== id);

  writeLocalList(CONFIG.historyKey, state.history);
  renderPersonalCollections();
}

function removeFromSaved(id) {
  state.saved = state.saved.filter(item => item !== id);

  writeLocalList(CONFIG.savedKey, state.saved);
  renderPersonalCollections();
}

function clearHistory() {
  if (!state.history.length) {
    showStatus("Your history is already empty.");
    return;
  }

  if (!window.confirm("Clear your entire search history?")) return;

  state.history = [];

  writeLocalList(CONFIG.historyKey, state.history);
  renderPersonalCollections();

  showStatus("Search history cleared.");
}

function clearSaved() {
  if (!state.saved.length) {
    showStatus("Your Saved Words collection is already empty.");
    return;
  }

  if (!window.confirm("Remove all words from Saved Words?")) return;

  state.saved = [];

  writeLocalList(CONFIG.savedKey, state.saved);
  renderPersonalCollections();

  showStatus("Saved Words collection cleared.");
}


/* =========================================
   DATA LOADING
   ========================================= */

async function loadJSON(path) {
  const response = await fetch(path, { cache: "no-cache" });

  if (!response.ok) {
    throw new Error(`Could not load ${path}: ${response.status}`);
  }

  return response.json();
}

async function initialise() {
  showStatus("Loading dictionary...");

  try {
    const [entriesData, categoriesData] = await Promise.all([
      loadJSON(CONFIG.entriesFile),
      loadJSON(CONFIG.categoriesFile).catch(() => [])
    ]);

    state.entries = Array.isArray(entriesData)
      ? entriesData
      : asArray(entriesData.entries);

    state.categories = Array.isArray(categoriesData)
      ? categoriesData
      : asArray(categoriesData.categories);

    state.entries = state.entries.filter(entry =>
      entry &&
      typeof entry.id === "string" &&
      typeof entry.term === "string" &&
      typeof entry.definition === "string"
    );

    if (!state.entries.length) {
      throw new Error("No valid dictionary entries were found.");
    }

    loadPersonalCollections();
    populateFilters();
    updateResults();

    if (elements.datasetVersion) {
      elements.datasetVersion.textContent =
        `Dataset ${entriesData.version || "available"}`;
    }

    showStatus(
      `${state.entries.length.toLocaleString()} dictionary entries loaded.`
    );

  } catch (error) {
    console.error("Dictionary loading error:", error);

    showStatus(
      "The dictionary could not load. Check your connection and dataset files.",
      true
    );

    if (elements.entriesGrid) {
      elements.entriesGrid.innerHTML = `
        <p class="empty-state">
          Dictionary data is currently unavailable.
          Please try again when the data files are accessible.
        </p>
      `;
    }
  }
}


/* =========================================
   FILTERS
   ========================================= */

function collectEntryValues(field) {
  return state.entries.flatMap(entry => {
    if (field === "categories") return getCategories(entry);

    return asArray(entry[field]);
  });
}

function populateSelect(select, values, defaultLabel) {
  if (!select) return;

  const currentValue = select.value || "all";

  select.innerHTML = `
    <option value="all">${escapeHTML(defaultLabel)}</option>
    ${unique(values.map(String))
      .sort((a, b) => a.localeCompare(b))
      .map(value => `
        <option value="${escapeHTML(value)}">
          ${escapeHTML(value)}
        </option>
      `)
      .join("")}
  `;

  if ([...select.options].some(option => option.value === currentValue)) {
    select.value = currentValue;
  }
}

function populateFilters() {
  const categoryValues = [
    ...state.categories.map(item =>
      typeof item === "object"
        ? item.name || item.title || ""
        : item
    ),
    ...collectEntryValues("categories")
  ];

  populateSelect(
    elements.categoryFilter,
    categoryValues,
    "All categories"
  );

  populateSelect(
    elements.levelFilter,
    collectEntryValues("level"),
    "All levels"
  );

  populateSelect(
    elements.usageFilter,
    collectEntryValues("usageCategories"),
    "All usage types"
  );

  populateSelect(
    elements.regionFilter,
    collectEntryValues("regions"),
    "All regions"
  );
}


/* =========================================
   SEARCH AND FILTERING
   ========================================= */

function entryMatchesSearch(entry, query) {
  if (!query) return true;

  const origin = getOrigin(entry);
  const guidance = getGuidance(entry);

  const searchable = [
    entry.term,
    entry.definition,
    entry.partOfSpeech,
    entry.pronunciation,
    entry.context,
    origin.description,
    origin.confidence,
    guidance.sensitivity,
    guidance.faithBased,
    ...asArray(entry.examples),
    ...asArray(entry.synonyms),
    ...asArray(entry.antonyms),
    ...getCategories(entry),
    ...asArray(entry.regions),
    ...asArray(entry.generation),
    ...asArray(entry.usageCategories)
  ].map(item => {
    if (typeof item === "object" && item !== null) {
      return Object.values(item).join(" ");
    }

    return String(item ?? "");
  }).join(" ");

  return normalise(searchable).includes(normalise(query));
}

function entryMatchesFilters(entry) {
  if (
    state.category !== "all" &&
    !getCategories(entry).includes(state.category)
  ) {
    return false;
  }

  if (
    state.level !== "all" &&
    getLevel(entry) !== state.level
  ) {
    return false;
  }

  if (
    state.usage !== "all" &&
    !asArray(entry.usageCategories).includes(state.usage)
  ) {
    return false;
  }

  if (
    state.region !== "all" &&
    !asArray(entry.regions).includes(state.region)
  ) {
    return false;
  }

  return true;
}

function updateResults() {
  state.search = elements.searchInput?.value.trim() || "";
  state.category = elements.categoryFilter?.value || "all";
  state.level = elements.levelFilter?.value || "all";
  state.usage = elements.usageFilter?.value || "all";
  state.region = elements.regionFilter?.value || "all";

  state.filteredEntries = state.entries
    .filter(entry =>
      entryMatchesSearch(entry, state.search) &&
      entryMatchesFilters(entry)
    )
    .sort((a, b) =>
      a.term.localeCompare(b.term, undefined, {
        sensitivity: "base"
      })
    );

  state.currentPage = 1;

  renderEntries();
}


/* =========================================
   SEARCH RESULT CARDS
   ========================================= */

function createEntryCard(entry) {
  const categories = getCategories(entry).slice(0, 3);
  const regions = asArray(entry.regions).slice(0, 2);

  const canCopy = Boolean(state.search);

  return `
    <article class="entry-card" data-entry-id="${escapeHTML(entry.id)}">

      <div class="entry-card-top">
        <span class="entry-number">
          ${escapeHTML(entry.id)}
        </span>

        <span class="entry-status">
          ${escapeHTML(getLevel(entry))}
        </span>
      </div>

      <h3>${escapeHTML(entry.term)}</h3>

      <p>
        ${escapeHTML(entry.partOfSpeech || "Word or expression")}
      </p>

      <div class="entry-tags">
        ${categories.map(category => `
          <span class="tag">${escapeHTML(category)}</span>
        `).join("")}

        ${regions.map(region => `
          <span class="tag">${escapeHTML(region)}</span>
        `).join("")}
      </div>

      <div class="entry-card-bottom">

        <button
          class="entry-open"
          type="button"
          data-action="open"
          data-id="${escapeHTML(entry.id)}">
          Explore entry
        </button>

        ${canCopy ? `
          <button
            class="copy-word-button"
            type="button"
            data-action="copy"
            data-id="${escapeHTML(entry.id)}">
            Copy word
          </button>
        ` : ""}

      </div>

    </article>
  `;
}

function renderEntries() {
  if (!elements.entriesGrid) return;

  const total = state.filteredEntries.length;
  const totalPages = Math.max(
    1,
    Math.ceil(total / CONFIG.entriesPerPage)
  );

  const start = (state.currentPage - 1) * CONFIG.entriesPerPage;
  const pageEntries = state.filteredEntries.slice(
    start,
    start + CONFIG.entriesPerPage
  );

  if (elements.resultCount) {
    elements.resultCount.textContent =
      `${total.toLocaleString()} result${total === 1 ? "" : "s"}`;
  }

  if (!total) {
    elements.entriesGrid.innerHTML = `
      <p class="empty-state">
        No matching entries found. Try another word or adjust your filters.
      </p>
    `;

    elements.pagination.innerHTML = "";
    return;
  }

  elements.entriesGrid.innerHTML = pageEntries
    .map(createEntryCard)
    .join("");

  renderPagination(totalPages);
}

function renderPagination(totalPages) {
  if (!elements.pagination) return;

  if (totalPages <= 1) {
    elements.pagination.innerHTML = "";
    return;
  }

  let html = `
    <button
      type="button"
      data-page="${state.currentPage - 1}"
      ${state.currentPage === 1 ? "disabled" : ""}>
      Previous
    </button>
  `;

  for (let page = 1; page <= totalPages; page++) {
    html += `
      <button
        type="button"
        data-page="${page}"
        class="${page === state.currentPage ? "active" : ""}"
        ${page === state.currentPage ? 'aria-current="page"' : ""}>
        ${page}
      </button>
    `;
  }

  html += `
    <button
      type="button"
      data-page="${state.currentPage + 1}"
      ${state.currentPage === totalPages ? "disabled" : ""}>
      Next
    </button>
  `;

  elements.pagination.innerHTML = html;
}

function changePage(page) {
  const totalPages = Math.max(
    1,
    Math.ceil(state.filteredEntries.length / CONFIG.entriesPerPage)
  );

  if (page < 1 || page > totalPages) return;

  state.currentPage = page;
  renderEntries();

  document.querySelector(".results-section")
    ?.scrollIntoView({ behavior: "smooth", block: "start" });
}


/* =========================================
   ENTRY DETAILS
   ========================================= */

function openEntry(entry) {
  if (!entry || !elements.entryDialog) return;

  state.currentEntry = entry;

  addToHistory(entry);
  renderDialogActions(entry);

  const origin = getOrigin(entry);
  const guidance = getGuidance(entry);

  const examples = asArray(entry.examples);
  const categories = getCategories(entry);
  const regions = asArray(entry.regions);
  const generations = asArray(entry.generation);
  const usage = asArray(entry.usageCategories);

  const exampleHTML = examples.length
    ? `<ul>${examples.map(example => {
        if (typeof example === "object" && example !== null) {
          const sentence = example.sentence || example.text || "";
          const note = example.note || example.context || "";

          return `
            <li>
              ${escapeHTML(sentence)}
              ${note ? `<p>${escapeHTML(note)}</p>` : ""}
            </li>
          `;
        }

        return `<li>${escapeHTML(example)}</li>`;
      }).join("")}</ul>`
    : "<p>No examples provided.</p>";

  elements.dialogContent.innerHTML = `
    <p class="eyebrow">
      ${escapeHTML(entry.id || "DICTIONARY ENTRY")}
    </p>

    <h2>${escapeHTML(entry.term)}</h2>

    <p>
      <strong>Part of speech:</strong>
      ${escapeHTML(entry.partOfSpeech || "Not specified")}
    </p>

    <p>
      <strong>Pronunciation:</strong>
      ${escapeHTML(entry.pronunciation || "Not provided")}
    </p>

    <h3>Definition</h3>
    <p>${escapeHTML(entry.definition)}</p>

    <h3>Examples</h3>
    ${exampleHTML}

    <h3>Categories</h3>
    ${renderList(categories)}

    <h3>Regions</h3>
    ${renderList(regions)}

    <h3>Generations</h3>
    ${renderList(generations)}

    <h3>Usage context</h3>
    ${entry.context
      ? `<p>${escapeHTML(entry.context)}</p>`
      : "<p>Not provided.</p>"}

    <h3>Usage categories</h3>
    ${renderList(usage)}

    <h3>Synonyms and related expressions</h3>
    ${renderList(entry.synonyms)}

    <h3>Antonyms</h3>
    ${renderList(entry.antonyms)}

    <h3>Origin and etymology</h3>

    <p>
      ${escapeHTML(origin.description || "Origin not established.")}
    </p>

    <p>
      <strong>Confidence:</strong>
      ${escapeHTML(origin.confidence || "Not specified")}
    </p>

    <h3>Usage guidance</h3>

    ${guidance.sensitivity
      ? `<p><strong>Sensitivity:</strong> ${escapeHTML(guidance.sensitivity)}</p>`
      : ""}

    ${guidance.faithBased
      ? `<p><strong>Faith-based note:</strong> ${escapeHTML(guidance.faithBased)}</p>`
      : ""}

    <h3>Suggested alternatives</h3>
    ${renderList(guidance.alternatives)}

    <h3>Editorial status</h3>
    <p>${escapeHTML(getStatus(entry))}</p>
  `;

  elements.entryDialog.showModal();
}

function renderDialogActions(entry) {
  if (!elements.dialogActions) return;

  const isSaved = state.saved.includes(entry.id);

  elements.dialogActions.innerHTML = `
    <button
      class="button button-outline"
      type="button"
      data-dialog-action="copy">
      Copy word
    </button>

    <button
      class="button"
      type="button"
      data-dialog-action="save">
      ${isSaved ? "Already saved" : "Save word"}
    </button>
  `;
}


/* =========================================
   HISTORY AND SAVED WORDS DISPLAY
   ========================================= */

function createPersonalCard(entry, collection) {
  const isHistory = collection === "history";

  return `
    <article class="personal-card" data-entry-id="${escapeHTML(entry.id)}">

      <div class="personal-card-top">
        <span class="entry-number">
          ${escapeHTML(entry.id)}
        </span>

        <span class="entry-status">
          ${isHistory ? "Previously searched" : "Saved word"}
        </span>
      </div>

      <h3>${escapeHTML(entry.term)}</h3>

      <p>
        ${escapeHTML(entry.partOfSpeech || "Word or expression")}
      </p>

      <div class="personal-card-actions">

        <button
          class="personal-open"
          type="button"
          data-action="open"
          data-id="${escapeHTML(entry.id)}">
          View entry
        </button>

        <button
          class="remove-item-button"
          type="button"
          data-action="remove-${collection}"
          data-id="${escapeHTML(entry.id)}">
          Remove
        </button>

      </div>

    </article>
  `;
}

function renderCollection(listElement, ids, collection, emptyMessage) {
  if (!listElement) return;

  const entries = ids
    .map(getEntryById)
    .filter(Boolean);

  if (!entries.length) {
    listElement.innerHTML = `
      <p class="empty-state">
        ${escapeHTML(emptyMessage)}
      </p>
    `;

    return;
  }

  listElement.innerHTML = entries
    .map(entry => createPersonalCard(entry, collection))
    .join("");
}

function renderPersonalCollections() {
  renderCollection(
    elements.historyList,
    state.history,
    "history",
    "Your search history will appear here."
  );

  renderCollection(
    elements.savedList,
    state.saved,
    "saved",
    "You have not saved any words yet."
  );

  if (elements.historyCount) {
    elements.historyCount.textContent = state.history.length;
  }

  if (elements.savedCount) {
    elements.savedCount.textContent = state.saved.length;
  }
}


/* =========================================
   NAVIGATION
   ========================================= */

function switchTab(tab) {
  const validTabs = ["dictionary", "history", "saved"];

  if (!validTabs.includes(tab)) return;

  state.activeTab = tab;

  const tabs = {
    dictionary: elements.dictionaryTab,
    history: elements.historyTab,
    saved: elements.savedTab
  };

  const panels = {
    dictionary: elements.dictionaryPanel,
    history: elements.historyPanel,
    saved: elements.savedPanel
  };

  Object.entries(tabs).forEach(([name, button]) => {
    if (!button) return;

    const active = name === tab;

    button.classList.toggle("active", active);
    button.setAttribute("aria-selected", String(active));
  });

  Object.entries(panels).forEach(([name, panel]) => {
    if (!panel) return;

    panel.hidden = name !== tab;
  });

  if (tab === "history" || tab === "saved") {
    renderPersonalCollections();
  }
}


/* =========================================
   COPY FUNCTIONALITY
   ========================================= */

async function copyText(text) {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
    } else {
      const temporary = document.createElement("textarea");

      temporary.value = text;
      temporary.style.position = "fixed";
      temporary.style.opacity = "0";

      document.body.appendChild(temporary);
      temporary.select();

      const successful = document.execCommand("copy");
      temporary.remove();

      if (!successful) {
        throw new Error("Copy command was unsuccessful.");
      }
    }

    showStatus("Copied successfully.");
  } catch (error) {
    console.warn("Copy failed:", error);
    showStatus("Copy was unavailable on this device.", true);
  }
}


/* =========================================
   EVENT HANDLING
   ========================================= */

function setupEvents() {
  elements.searchInput?.addEventListener("input", updateResults);

  elements.searchInput?.addEventListener("keydown", event => {
    if (event.key !== "Enter") return;

    event.preventDefault();

    const query = elements.searchInput.value.trim();

    if (!query) return;

    const exactMatch = state.filteredEntries.find(entry =>
      normalise(entry.term) === normalise(query)
    );

    if (exactMatch) {
      addToHistory(exactMatch);
      showStatus(`Added "${exactMatch.term}" to your search history.`);
    } else {
      showStatus("Open a matching result to add that word to your history.");
    }
  });

  elements.clearSearch?.addEventListener("click", () => {
    elements.searchInput.value = "";
    updateResults();
    elements.searchInput.focus();
  });

  [
    elements.categoryFilter,
    elements.levelFilter,
    elements.usageFilter,
    elements.regionFilter
  ].forEach(select => {
    select?.addEventListener("change", updateResults);
  });

  elements.resetFilters?.addEventListener("click", () => {
    [
      elements.categoryFilter,
      elements.levelFilter,
      elements.usageFilter,
      elements.regionFilter
    ].forEach(select => {
      if (select) select.value = "all";
    });

    updateResults();
  });

  elements.entriesGrid?.addEventListener("click", event => {
    const button = event.target.closest("button[data-action]");
    if (!button) return;

    const entry = getEntryById(button.dataset.id);
    if (!entry) return;

    if (button.dataset.action === "open") {
      openEntry(entry);
    }

    if (button.dataset.action === "copy") {
      copyText(entry.term);
    }
  });

  elements.pagination?.addEventListener("click", event => {
    const button = event.target.closest("button[data-page]");
    if (!button || button.disabled) return;

    changePage(Number(button.dataset.page));
  });

  elements.historyList?.addEventListener("click", event => {
    handlePersonalListClick(event, "history");
  });

  elements.savedList?.addEventListener("click", event => {
    handlePersonalListClick(event, "saved");
  });

  elements.dictionaryTab?.addEventListener("click", () => {
    switchTab("dictionary");
  });

  elements.historyTab?.addEventListener("click", () => {
    switchTab("history");
  });

  elements.savedTab?.addEventListener("click", () => {
    switchTab("saved");
  });

  elements.clearHistory?.addEventListener("click", clearHistory);
  elements.clearSaved?.addEventListener("click", clearSaved);

  elements.dialogActions?.addEventListener("click", event => {
    const button = event.target.closest("button[data-dialog-action]");
    if (!button || !state.currentEntry) return;

    const action = button.dataset.dialogAction;

    if (action === "copy") {
      copyText(state.currentEntry.term);
    }

    if (action === "save") {
      addToSaved(state.currentEntry);
      renderDialogActions(state.currentEntry);
    }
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
    deferredInstallPrompt = event;

    if (elements.installButton) {
      elements.installButton.hidden = false;
    }
  });

  elements.installButton?.addEventListener("click", installApplication);
}

function handlePersonalListClick(event, collection) {
  const button = event.target.closest("button[data-action]");
  if (!button) return;

  const id = button.dataset.id;
  const entry = getEntryById(id);

  if (button.dataset.action === "open" && entry) {
    openEntry(entry);
    return;
  }

  if (button.dataset.action === "remove-history") {
    removeFromHistory(id);
  }

  if (button.dataset.action === "remove-saved") {
    removeFromSaved(id);
  }
}


/* =========================================
   CONNECTION AND INSTALLATION
   ========================================= */

function updateConnectionState() {
  if (!elements.connectionState) return;

  const online = navigator.onLine;

  elements.connectionState.textContent = online
    ? "Online"
    : "Offline";

  elements.connectionState.style.color = online
    ? "#9bc59b"
    : "#e4cb91";
}

async function installApplication() {
  if (!deferredInstallPrompt) return;

  deferredInstallPrompt.prompt();

  await deferredInstallPrompt.userChoice;

  deferredInstallPrompt = null;

  if (elements.installButton) {
    elements.installButton.hidden = true;
  }
}

function registerServiceWorker() {
  if (!("serviceWorker" in navigator)) return;

  window.addEventListener("load", () => {
    navigator.serviceWorker.register("./service-worker.js")
      .then(registration => {
        console.log(
          "Service worker registered:",
          registration.scope
        );
      })
      .catch(error => {
        console.warn("Service worker registration failed:", error);
      });
  });
}


/* =========================================
   START APPLICATION
   ========================================= */

setupEvents();
updateConnectionState();
initialise();
registerServiceWorker();
