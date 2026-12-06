
"use strict";

/* =========================================
   GENZ DICTIONARY — APPLICATION ENGINE
   A-Z navigation and improved search
   ========================================= */

const CONFIG = {
  entriesFile: "data/entries.json",
  categoriesFile: "data/categories.json",
  entriesPerPage: 12,
  cacheName: "genz-dictionary-v1.1.0",
  historyKey: "genz_dictionary_history_v1",
  savedKey: "genz_dictionary_saved_v1",
  maximumHistory: 200,
  maximumSuggestions: 8
};

const state = {
  entries: [],
  categories: [],
  filteredEntries: [],
  currentPage: 1,
  search: "",
  letter: "",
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

  alphabetNavigation: document.getElementById("alphabetNavigation"),
  clearLetterFilter: document.getElementById("clearLetterFilter"),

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
let suggestionBox = null;
let activeSuggestionIndex = -1;


/* =========================================
   GENERAL HELPERS
   ========================================= */

function asArray(value) {
  if (Array.isArray(value)) return value;

  if (
    value === null ||
    value === undefined ||
    value === ""
  ) {
    return [];
  }

  return [value];
}

function normalise(value) {
  return String(value ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim()
    .replace(/\s+/g, " ");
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
    .map(item =>
      typeof item === "object" && item !== null
        ? item.name || item.title || ""
        : item
    )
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

function renderList(items) {
  const values = asArray(items)
    .map(item => {
      if (typeof item === "object" && item !== null) {
        return (
          item.term ||
          item.text ||
          item.name ||
          item.description ||
          ""
        );
      }

      return item;
    })
    .filter(Boolean);

  if (!values.length) {
    return "<p>Not provided.</p>";
  }

  return `
    <ul>
      ${values.map(value =>
        `<li>${escapeHTML(value)}</li>`
      ).join("")}
    </ul>
  `;
}


/* =========================================
   LOCAL STORAGE
   ========================================= */

function readLocalList(key) {
  try {
    const stored = JSON.parse(
      localStorage.getItem(key) || "[]"
    );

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
  const response = await fetch(path, {
    cache: "no-cache"
  });

  if (!response.ok) {
    throw new Error(
      `Could not load ${path}: ${response.status}`
    );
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
      throw new Error(
        "No valid dictionary entries were found."
      );
    }

    loadPersonalCollections();
    populateFilters();

    updateAlphabetButtons();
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
    if (field === "categories") {
      return getCategories(entry);
    }

    return asArray(entry[field])
      .map(item =>
        typeof item === "object" && item !== null
          ? item.name || item.title || ""
          : item
      )
      .filter(Boolean);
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

  if (
    [...select.options].some(
      option => option.value === currentValue
    )
  ) {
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
   A-Z ALPHABET NAVIGATION
   ========================================= */

function updateAlphabetButtons() {
  const buttons =
    elements.alphabetNavigation?.querySelectorAll(
      "button[data-letter]"
    ) || [];

  buttons.forEach(button => {
    const active =
      button.dataset.letter === state.letter;

    button.classList.toggle("active", active);

    button.setAttribute(
      "aria-pressed",
      String(active)
    );
  });

  if (elements.clearLetterFilter) {
    elements.clearLetterFilter.disabled =
      !state.letter;
  }
}

function entryMatchesLetter(entry) {
  if (!state.letter) return true;

  return normalise(entry.term).startsWith(
    normalise(state.letter)
  );
}


/* =========================================
   SEARCH AND FILTERING
   ========================================= */

// Search is performed against dictionary terms only.
// Definitions, examples and other fields cannot introduce
// unrelated search results.

function entryMatchesSearch(entry, query) {
  if (!query) return true;

  const searchTerm = normalise(query);
  const dictionaryTerm = normalise(entry.term);

  return dictionaryTerm.startsWith(searchTerm);
}

function entryMatchesFilters(entry) {
  if (
    state.category !== "all" &&
    !getCategories(entry).some(
      value => normalise(value) === normalise(state.category)
    )
  ) {
    return false;
  }

  if (
    state.level !== "all" &&
    normalise(getLevel(entry)) !== normalise(state.level)
  ) {
    return false;
  }

  if (
    state.usage !== "all" &&
    !asArray(entry.usageCategories).some(
      value => normalise(value) === normalise(state.usage)
    )
  ) {
    return false;
  }

  if (
    state.region !== "all" &&
    !asArray(entry.regions).some(
      value => normalise(value) === normalise(state.region)
    )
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
      entryMatchesLetter(entry) &&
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
   LIVE SEARCH AUTOCOMPLETE
   ========================================= */

function setupAutocomplete() {
  if (!elements.searchInput || suggestionBox) return;

  suggestionBox = document.createElement("div");

  suggestionBox.id = "searchSuggestions";

  suggestionBox.setAttribute("role", "listbox");
  suggestionBox.hidden = true;

  Object.assign(suggestionBox.style, {
    width: "100%",
    marginTop: "6px",
    background: "#171717",
    border: "1px solid #8b682b",
    borderRadius: "10px",
    overflow: "hidden",
    zIndex: "1000",
    position: "relative"
  });

  elements.searchInput.insertAdjacentElement(
    "afterend",
    suggestionBox
  );

  elements.searchInput.setAttribute("role", "combobox");

  elements.searchInput.setAttribute(
    "aria-autocomplete",
    "list"
  );

  elements.searchInput.setAttribute(
    "aria-expanded",
    "false"
  );

  elements.searchInput.setAttribute(
    "aria-controls",
    "searchSuggestions"
  );

  suggestionBox.addEventListener("click", event => {
    const button = event.target.closest(
      "button[data-suggestion-id]"
    );

    if (!button) return;

    const entry = getEntryById(
      button.dataset.suggestionId
    );

    if (
      entry &&
      entryMatchesSearch(entry, elements.searchInput.value) &&
      entryMatchesLetter(entry) &&
      entryMatchesFilters(entry)
    ) {
      hideSuggestions();
      openEntry(entry);
    }
  });

  document.addEventListener("click", event => {
    if (
      !elements.searchInput.contains(event.target) &&
      !suggestionBox.contains(event.target)
    ) {
      hideSuggestions();
    }
  });
}

function hideSuggestions() {
  if (!suggestionBox) return;

  suggestionBox.hidden = true;
  suggestionBox.innerHTML = "";

  activeSuggestionIndex = -1;

  elements.searchInput?.setAttribute(
    "aria-expanded",
    "false"
  );
}

function getSuggestions(query) {
  const searchTerm = normalise(query);

  if (!searchTerm) return [];

  return state.entries
    .filter(entry =>
      entryMatchesFilters(entry) &&
      entryMatchesLetter(entry) &&
      entryMatchesSearch(entry, searchTerm)
    )
    .sort((a, b) =>
      a.term.localeCompare(b.term, undefined, {
        sensitivity: "base"
      })
    )
    .slice(0, CONFIG.maximumSuggestions);
}

function renderSuggestions(query) {
  if (!suggestionBox) return;

  const trimmedQuery = query.trim();

  if (!trimmedQuery) {
    hideSuggestions();
    return;
  }

  const suggestions = getSuggestions(trimmedQuery);

  if (!suggestions.length) {
    hideSuggestions();
    return;
  }

  activeSuggestionIndex = -1;

  suggestionBox.innerHTML = suggestions.map(entry => `
    <button
      type="button"
      role="option"
      aria-selected="false"
      data-suggestion-id="${escapeHTML(entry.id)}"
      class="search-suggestion"
      style="
        display:block;
        width:100%;
        padding:12px 14px;
        border:0;
        border-bottom:1px solid #38332a;
        background:#171717;
        color:#f7f3e9;
        text-align:left;
        cursor:pointer;
        font-size:15px;
      "
    >
      <strong>${escapeHTML(entry.term)}</strong>

      <span style="
        display:block;
        margin-top:3px;
        color:#c5ad78;
        font-size:12px;
      ">
        ${escapeHTML(entry.partOfSpeech || "Word or expression")}
        · ${escapeHTML(getLevel(entry))}
      </span>
    </button>
  `).join("");

  suggestionBox.hidden = false;

  elements.searchInput.setAttribute(
    "aria-expanded",
    "true"
  );
}

function selectSuggestion(index) {
  if (!suggestionBox) return;

  const buttons = [
    ...suggestionBox.querySelectorAll(
      "button[data-suggestion-id]"
    )
  ];

  if (!buttons.length) return;
  if (index < 0 || index >= buttons.length) return;

  activeSuggestionIndex = index;

  buttons.forEach((button, buttonIndex) => {
    const active = buttonIndex === index;

    button.style.background = active
      ? "#39301e"
      : "#171717";

    button.setAttribute(
      "aria-selected",
      String(active)
    );
  });

  buttons[index].scrollIntoView({
    block: "nearest"
  });
}

function openSelectedSuggestion() {
  if (
    activeSuggestionIndex < 0 ||
    !suggestionBox
  ) {
    return false;
  }

  const buttons = suggestionBox.querySelectorAll(
    "button[data-suggestion-id]"
  );

  const selected = buttons[activeSuggestionIndex];

  if (!selected) return false;

  const entry = getEntryById(
    selected.dataset.suggestionId
  );

  if (
    !entry ||
    !entryMatchesSearch(entry, elements.searchInput.value) ||
    !entryMatchesLetter(entry) ||
    !entryMatchesFilters(entry)
  ) {
    return false;
  }

  hideSuggestions();
  openEntry(entry);

  return true;
}


/* =========================================
   SEARCH RESULT CARDS
   ========================================= */

function createEntryCard(entry) {
  const categories = getCategories(entry).slice(0, 3);
  const regions = asArray(entry.regions).slice(0, 2);

  const canCopy = Boolean(state.search);

  return `
    <article
      class="entry-card"
      data-entry-id="${escapeHTML(entry.id)}"
    >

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
          data-id="${escapeHTML(entry.id)}"
        >
          Explore entry
        </button>

        ${canCopy ? `
          <button
            class="copy-word-button"
            type="button"
            data-action="copy"
            data-id="${escapeHTML(entry.id)}"
          >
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

  const start =
    (state.currentPage - 1) * CONFIG.entriesPerPage;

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
        No matching entries found.
        Try another word or adjust your filters.
      </p>
    `;

    if (elements.pagination) {
      elements.pagination.innerHTML = "";
    }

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
      ${state.currentPage === 1 ? "disabled" : ""}
    >
      Previous
    </button>
  `;

  for (let page = 1; page <= totalPages; page++) {
    html += `
      <button
        type="button"
        data-page="${page}"
        class="${page === state.currentPage ? "active" : ""}"
        ${page === state.currentPage ? 'aria-current="page"' : ""}
      >
        ${page}
      </button>
    `;
  }

  html += `
    <button
      type="button"
      data-page="${state.currentPage + 1}"
      ${state.currentPage === totalPages ? "disabled" : ""}
    >
      Next
    </button>
  `;

  elements.pagination.innerHTML = html;
}

function changePage(page) {
  const totalPages = Math.max(
    1,
    Math.ceil(
      state.filteredEntries.length / CONFIG.entriesPerPage
    )
  );

  if (page < 1 || page > totalPages) return;

  state.currentPage = page;

  renderEntries();

  document.querySelector(".results-section")
    ?.scrollIntoView({
      behavior: "smooth",
      block: "start"
    });
}


/* =========================================
   ENTRY DETAILS
   ========================================= */

function openEntry(entry) {
  if (
    !entry ||
    !elements.entryDialog ||
    !elements.dialogContent
  ) {
    return;
  }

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
        if (
          typeof example === "object" &&
          example !== null
        ) {
          const sentence =
            example.sentence || example.text || "";

          const note =
            example.note || example.context || "";

          return `
            <li>
              ${escapeHTML(sentence)}
              ${note
                ? `<p>${escapeHTML(note)}</p>`
                : ""}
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
      ${escapeHTML(
        origin.description || "Origin not established."
      )}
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
      data-dialog-action="copy"
    >
      Copy word
    </button>

    <button
      class="button"
      type="button"
      data-dialog-action="save"
    >
      ${isSaved ? "Already saved" : "Save word"}
    </button>
  `;
}


/* =========================================
   HISTORY AND SAVED WORDS
   ========================================= */

function createPersonalCard(entry, collection) {
  const isHistory = collection === "history";

  return `
    <article
      class="personal-card"
      data-entry-id="${escapeHTML(entry.id)}"
    >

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
          data-id="${escapeHTML(entry.id)}"
        >
          View entry
        </button>

        <button
          class="remove-item-button"
          type="button"
          data-action="remove-${collection}"
          data-id="${escapeHTML(entry.id)}"
        >
          Remove
        </button>

      </div>

    </article>
  `;
}

function renderCollection(
  listElement,
  ids,
  collection,
  emptyMessage
) {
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
    .map(entry =>
      createPersonalCard(entry, collection)
    )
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
    elements.historyCount.textContent =
      state.history.length;
  }

  if (elements.savedCount) {
    elements.savedCount.textContent =
      state.saved.length;
  }
}


/* =========================================
   MAIN NAVIGATION
   ========================================= */

function switchTab(tab) {
  const validTabs = [
    "dictionary",
    "history",
    "saved"
  ];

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

    button.setAttribute(
      "aria-selected",
      String(active)
    );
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
    if (
      navigator.clipboard &&
      window.isSecureContext
    ) {
      await navigator.clipboard.writeText(text);

    } else {
      const temporary =
        document.createElement("textarea");

      temporary.value = text;
      temporary.style.position = "fixed";
      temporary.style.opacity = "0";

      document.body.appendChild(temporary);

      temporary.select();

      const successful =
        document.execCommand("copy");

      temporary.remove();

      if (!successful) {
        throw new Error(
          "Copy command was unsuccessful."
        );
      }
    }

    showStatus("Copied successfully.");

  } catch (error) {
    console.warn("Copy failed:", error);

    showStatus(
      "Copy was unavailable on this device.",
      true
    );
  }
}


/* =========================================
   EVENT HANDLING
   ========================================= */

function setupEvents() {

  // Search field
  elements.searchInput?.addEventListener("input", () => {
    updateResults();

    renderSuggestions(
      elements.searchInput.value
    );
  });

  // Keyboard controls for autocomplete
  elements.searchInput?.addEventListener(
    "keydown",
    event => {

      if (event.key === "ArrowDown") {
        event.preventDefault();

        const buttons =
          suggestionBox?.querySelectorAll(
            "button[data-suggestion-id]"
          ) || [];

        if (buttons.length) {
          const nextIndex =
            activeSuggestionIndex + 1;

          selectSuggestion(
            nextIndex >= buttons.length
              ? 0
              : nextIndex
          );
        }

        return;
      }

      if (event.key === "ArrowUp") {
        event.preventDefault();

        const buttons =
          suggestionBox?.querySelectorAll(
            "button[data-suggestion-id]"
          ) || [];

        if (buttons.length) {
          const previousIndex =
            activeSuggestionIndex - 1;

          selectSuggestion(
            previousIndex < 0
              ? buttons.length - 1
              : previousIndex
          );
        }

        return;
      }

      if (event.key === "Escape") {
        hideSuggestions();
        return;
      }

      if (event.key === "Enter") {
        event.preventDefault();

        if (openSelectedSuggestion()) return;

        const query =
          elements.searchInput.value.trim();

        if (!query) return;

        const exactMatch = state.entries.find(entry =>
          entryMatchesFilters(entry) &&
          entryMatchesLetter(entry) &&
          normalise(entry.term) === normalise(query)
        );

        if (exactMatch) {
          hideSuggestions();
          openEntry(exactMatch);
        } else {
          showStatus(
            "Choose a matching suggestion or open a search result."
          );
        }
      }
    }
  );

  // Clear search
  elements.clearSearch?.addEventListener(
    "click",
    () => {
      elements.searchInput.value = "";

      hideSuggestions();
      updateResults();

      elements.searchInput.focus();
    }
  );

  // A-Z alphabet navigation
  elements.alphabetNavigation?.addEventListener(
    "click",
    event => {
      const button = event.target.closest(
        "button[data-letter]"
      );

      if (!button) return;

      const selectedLetter = button.dataset.letter;

      state.letter =
        state.letter === selectedLetter
          ? ""
          : selectedLetter;

      updateAlphabetButtons();
      hideSuggestions();
      updateResults();

      if (elements.searchInput?.value.trim()) {
        renderSuggestions(elements.searchInput.value);
      }
    }
  );

  // Clear alphabet selection
  elements.clearLetterFilter?.addEventListener(
    "click",
    () => {
      state.letter = "";

      updateAlphabetButtons();
      hideSuggestions();
      updateResults();

      if (elements.searchInput?.value.trim()) {
        renderSuggestions(elements.searchInput.value);
      }
    }
  );

  // Dropdown filters
  [
    elements.categoryFilter,
    elements.levelFilter,
    elements.usageFilter,
    elements.regionFilter
  ].forEach(select => {
    select?.addEventListener("change", () => {
      updateResults();

      if (elements.searchInput?.value.trim()) {
        renderSuggestions(
          elements.searchInput.value
        );
      }
    });
  });

  // Reset all filters, including alphabet
  elements.resetFilters?.addEventListener(
    "click",
    () => {
      [
        elements.categoryFilter,
        elements.levelFilter,
        elements.usageFilter,
        elements.regionFilter
      ].forEach(select => {
        if (select) select.value = "all";
      });

      state.letter = "";

      updateAlphabetButtons();
      hideSuggestions();
      updateResults();

      if (elements.searchInput?.value.trim()) {
        renderSuggestions(elements.searchInput.value);
      }
    }
  );

  // Dictionary result actions
  elements.entriesGrid?.addEventListener(
    "click",
    event => {
      const button = event.target.closest(
        "button[data-action]"
      );

      if (!button) return;

      const entry = getEntryById(
        button.dataset.id
      );

      if (!entry) return;

      if (button.dataset.action === "open") {
        openEntry(entry);
      }

      if (button.dataset.action === "copy") {
        if (
          !state.search ||
          !state.filteredEntries.some(
            item => item.id === entry.id
          )
        ) {
          showStatus(
            "Search for this word before copying it.",
            true
          );

          return;
        }

        copyText(entry.term);
      }
    }
  );

  // Pagination
  elements.pagination?.addEventListener(
    "click",
    event => {
      const button = event.target.closest(
        "button[data-page]"
      );

      if (!button || button.disabled) return;

      changePage(
        Number(button.dataset.page)
      );
    }
  );

  // History actions
  elements.historyList?.addEventListener(
    "click",
    event => {
      handlePersonalListClick(event, "history");
    }
  );

  // Saved words actions
  elements.savedList?.addEventListener(
    "click",
    event => {
      handlePersonalListClick(event, "saved");
    }
  );

  // Main tabs
  elements.dictionaryTab?.addEventListener(
    "click",
    () => switchTab("dictionary")
  );

  elements.historyTab?.addEventListener(
    "click",
    () => switchTab("history")
  );

  elements.savedTab?.addEventListener(
    "click",
    () => switchTab("saved")
  );

  // Clear collections
  elements.clearHistory?.addEventListener(
    "click",
    clearHistory
  );

  elements.clearSaved?.addEventListener(
    "click",
    clearSaved
  );

  // Entry dialog actions
  elements.dialogActions?.addEventListener(
    "click",
    event => {
      const button = event.target.closest(
        "button[data-dialog-action]"
      );

      if (!button || !state.currentEntry) return;

      const action =
        button.dataset.dialogAction;

      if (action === "copy") {
        copyText(state.currentEntry.term);
      }

      if (action === "save") {
        addToSaved(state.currentEntry);

        renderDialogActions(
          state.currentEntry
        );
      }
    }
  );

  // Close dialog
  elements.closeDialog?.addEventListener(
    "click",
    () => {
      elements.entryDialog?.close();
    }
  );

  elements.entryDialog?.addEventListener(
    "click",
    event => {
      if (event.target === elements.entryDialog) {
        elements.entryDialog.close();
      }
    }
  );

  // Connection changes
  window.addEventListener(
    "online",
    updateConnectionState
  );

  window.addEventListener(
    "offline",
    updateConnectionState
  );

  // PWA installation prompt
  window.addEventListener(
    "beforeinstallprompt",
    event => {
      event.preventDefault();

      deferredInstallPrompt = event;

      if (elements.installButton) {
        elements.installButton.hidden = false;
      }
    }
  );

  elements.installButton?.addEventListener(
    "click",
    installApplication
  );
}


/* =========================================
   HISTORY AND SAVED WORD ACTIONS
   ========================================= */

function handlePersonalListClick(event, collection) {
  const button = event.target.closest(
    "button[data-action]"
  );

  if (!button) return;

  const id = button.dataset.id;
  const entry = getEntryById(id);

  if (
    button.dataset.action === "open" &&
    entry
  ) {
    openEntry(entry);
    return;
  }

  if (
    button.dataset.action === "remove-history"
  ) {
    removeFromHistory(id);
  }

  if (
    button.dataset.action === "remove-saved"
  ) {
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
    navigator.serviceWorker
      .register("./service-worker.js")
      .then(registration => {
        console.log(
          "Service worker registered:",
          registration.scope
        );

        registration.update().catch(error => {
          console.warn(
            "Service worker update check failed:",
            error
          );
        });
      })
      .catch(error => {
        console.warn(
          "Service worker registration failed:",
          error
        );
      });
  });
}


/* =========================================
   START APPLICATION
   ========================================= */

updateAlphabetButtons();
setupEvents();
setupAutocomplete();
updateConnectionState();
initialise();
registerServiceWorker();
