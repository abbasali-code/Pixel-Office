(() => {
  "use strict";

  const dialog = document.getElementById("versionHistoryDialog");
  const openButton = document.getElementById("versionHistoryButton");
  const closeButton = document.getElementById("closeVersionHistoryButton");
  const createButton = document.getElementById("createVersionButton");
  const saveForm = document.getElementById("versionSaveForm");
  const saveNameInput = document.getElementById("versionNameInput");
  const cancelSaveButton = document.getElementById("cancelVersionSaveButton");
  const versionList = document.getElementById("versionHistoryList");
  const versionCount = document.getElementById("versionHistoryCount");
  const status = document.getElementById("versionHistoryStatus");
  const detailEmpty = document.getElementById("versionDetailEmpty");
  const detail = document.getElementById("versionDetail");
  const detailType = document.getElementById("versionDetailType");
  const detailName = document.getElementById("versionDetailName");
  const detailDate = document.getElementById("versionDetailDate");
  const detailStats = document.getElementById("versionDetailStats");
  const textPreview = document.getElementById("versionTextPreview");
  const previewSection = document.getElementById("versionPreviewSection");
  const compareSection = document.getElementById("versionCompareSection");
  const diffOutput = document.getElementById("versionDiffOutput");
  const compareButton = document.getElementById("compareVersionButton");
  const restoreButton = document.getElementById("restoreVersionButton");
  const closeCompareButton = document.getElementById("closeVersionCompareButton");
  const filterButtons = Array.from(document.querySelectorAll("[data-version-filter]"));

  if (!dialog || !openButton || !versionList) return;

  const STORE_NAME = "documentVersions";
  const MAX_VERSIONS = 30;
  const AUTO_VERSION_INTERVAL = 2 * 60 * 1000;
  let bridge = null;
  let database = null;
  let activeDocumentId = null;
  let versions = [];
  let selectedVersionId = null;
  let activeFilter = "all";
  let isBusy = false;
  let activationToken = 0;

  const typeNames = {
    initial: "نسخه آغازین",
    auto: "ذخیره خودکار",
    manual: "نسخه دستی",
    safety: "نقطه بازیابی امن",
    restore: "پس از بازیابی"
  };

  function setStatus(message, state) {
    status.textContent = message;
    status.dataset.state = state || "normal";
  }

  function createId() {
    if (window.crypto && typeof window.crypto.randomUUID === "function") {
      return "version-" + window.crypto.randomUUID();
    }
    return "version-" + Date.now().toString(36) + "-" +
      Math.random().toString(36).slice(2, 11);
  }

  function readVersions(documentId) {
    return new Promise((resolve, reject) => {
      if (!database || !documentId) {
        resolve([]);
        return;
      }
      let transaction;
      try {
        transaction = database.transaction(STORE_NAME, "readonly");
      } catch (error) {
        reject(error);
        return;
      }
      const store = transaction.objectStore(STORE_NAME);
      const request = store.index("documentId").getAll(IDBKeyRange.only(documentId));
      let records = [];
      request.onsuccess = () => { records = request.result || []; };
      transaction.oncomplete = () => {
        records.sort((a, b) => Number(b.createdAt || 0) - Number(a.createdAt || 0));
        resolve(records);
      };
      transaction.onerror = () => reject(transaction.error || request.error);
      transaction.onabort = () => reject(transaction.error || new Error("خواندن تاریخچه ناموفق بود."));
    });
  }

  function writeVersion(record) {
    return new Promise((resolve, reject) => {
      let transaction;
      try {
        transaction = database.transaction(STORE_NAME, "readwrite");
        transaction.objectStore(STORE_NAME).put(record);
      } catch (error) {
        reject(error);
        return;
      }
      transaction.oncomplete = () => resolve(record);
      transaction.onerror = () => reject(transaction.error || new Error("ثبت نسخه ناموفق بود."));
      transaction.onabort = () => reject(transaction.error || new Error("ثبت نسخه لغو شد."));
    });
  }

  function deleteVersionIds(ids) {
    if (!ids.length) return Promise.resolve();
    return new Promise((resolve, reject) => {
      let transaction;
      try {
        transaction = database.transaction(STORE_NAME, "readwrite");
        const store = transaction.objectStore(STORE_NAME);
        ids.forEach(id => store.delete(id));
      } catch (error) {
        reject(error);
        return;
      }
      transaction.oncomplete = resolve;
      transaction.onerror = () => reject(transaction.error || new Error("پاک‌سازی نسخه‌های قدیمی ناموفق بود."));
      transaction.onabort = () => reject(transaction.error || new Error("پاک‌سازی نسخه‌ها لغو شد."));
    });
  }

  async function trimHistory(documentId) {
    const all = await readVersions(documentId);
    if (all.length <= MAX_VERSIONS) return;

    const oldestFirst = all.slice().sort((a, b) => Number(a.createdAt || 0) - Number(b.createdAt || 0));
    const removable = [
      ...oldestFirst.filter(item => item.kind === "auto"),
      ...oldestFirst.filter(item => item.kind !== "auto" && item.kind !== "manual"),
      ...oldestFirst.filter(item => item.kind === "manual")
    ];
    const removeCount = all.length - MAX_VERSIONS;
    await deleteVersionIds(removable.slice(0, removeCount).map(item => item.id));
  }

  function createRecord(snapshot, kind, label, fixedId) {
    return {
      id: fixedId || createId(),
      documentId: snapshot.id,
      title: snapshot.title || "بدون عنوان",
      html: typeof snapshot.html === "string" ? snapshot.html : "",
      direction: snapshot.direction === "ltr" ? "ltr" : "rtl",
      textAlign: snapshot.textAlign || "",
      background: snapshot.background || null,
      kind: kind || "manual",
      label: label || typeNames[kind] || "نسخه سند",
      createdAt: Date.now()
    };
  }

  function sameSnapshot(a, b) {
    if (!a || !b) return false;
    if (a.title !== b.title || a.html !== b.html ||
        a.direction !== b.direction || a.textAlign !== b.textAlign) return false;
    try {
      return JSON.stringify(a.background || null) === JSON.stringify(b.background || null);
    } catch {
      return a.background === b.background;
    }
  }

  async function createVersion(snapshot, kind, label, fixedId) {
    if (!snapshot || !snapshot.id || snapshot.id !== activeDocumentId) {
      throw new Error("سند فعال برای ثبت نسخه مشخص نیست.");
    }
    const record = createRecord(snapshot, kind, label, fixedId);
    await writeVersion(record);
    await trimHistory(record.documentId);
    if (kind !== "auto" && kind !== "initial") activeFilter = "all";
    await refreshVersions(record.id);
    return record;
  }

  function formatDate(timestamp) {
    try {
      return new Intl.DateTimeFormat("fa-IR", {
        dateStyle: "medium",
        timeStyle: "short"
      }).format(new Date(Number(timestamp)));
    } catch {
      return new Date(Number(timestamp)).toLocaleString();
    }
  }

  function extractText(html) {
    const parsed = new DOMParser().parseFromString(
      "<!doctype html><html><body>" + (html || "") + "</body></html>",
      "text/html"
    );
    const blockTags = new Set([
      "ADDRESS", "ARTICLE", "BLOCKQUOTE", "DIV", "DL", "DT", "DD",
      "FIELDSET", "FIGCAPTION", "FIGURE", "FOOTER", "H1", "H2", "H3",
      "H4", "H5", "H6", "HEADER", "LI", "MAIN", "OL", "P", "PRE",
      "SECTION", "TABLE", "TR", "UL"
    ]);

    function readNode(node) {
      if (node.nodeType === Node.TEXT_NODE) return node.nodeValue || "";
      if (node.nodeType !== Node.ELEMENT_NODE && node.nodeType !== Node.DOCUMENT_FRAGMENT_NODE) return "";
      if (node.nodeName === "BR") return "\n";
      if (node.nodeName === "SCRIPT" || node.nodeName === "STYLE") return "";

      let text = "";
      node.childNodes.forEach(child => { text += readNode(child); });
      if (blockTags.has(node.nodeName)) return "\n" + text + "\n";
      return text;
    }

    return readNode(parsed.body)
      .replace(/\u00a0/g, " ")
      .replace(/[ \t]+\n/g, "\n")
      .replace(/\n[ \t]+/g, "\n")
      .replace(/\n{3,}/g, "\n\n")
      .trim();
  }

  function wordCount(text) {
    const normalized = (text || "").trim();
    return normalized ? normalized.split(/\s+/u).length : 0;
  }

  function appendStat(label, value) {
    const item = document.createElement("span");
    item.className = "version-stat-item";
    const strong = document.createElement("strong");
    strong.textContent = Number(value).toLocaleString("fa-IR");
    const small = document.createElement("span");
    small.textContent = label;
    item.append(strong, small);
    detailStats.append(item);
  }

  function getSelectedVersion() {
    return versions.find(item => item.id === selectedVersionId) || null;
  }

  function visibleVersions() {
    if (activeFilter === "manual") return versions.filter(item => item.kind === "manual");
    if (activeFilter === "auto") {
      return versions.filter(item => item.kind === "auto" || item.kind === "initial");
    }
    return versions;
  }

  function renderVersionList() {
    const visible = visibleVersions();
    versionList.replaceChildren();
    versionCount.textContent = versions.length.toLocaleString("fa-IR") + " نسخه";

    filterButtons.forEach(button => {
      const active = button.dataset.versionFilter === activeFilter;
      button.classList.toggle("is-active", active);
      button.setAttribute("aria-pressed", String(active));
    });

    if (!visible.length) {
      const empty = document.createElement("div");
      empty.className = "version-list-empty";
      const symbol = document.createElement("span");
      symbol.textContent = "↶";
      const heading = document.createElement("strong");
      heading.textContent = activeFilter === "manual"
        ? "هنوز نسخه دستی ثبت نشده"
        : "هنوز نسخه‌ای وجود ندارد";
      const copy = document.createElement("p");
      copy.textContent = "با ثبت نسخه جدید، یک نقطه بازیابی مطمئن برای این سند داشته باش.";
      empty.append(symbol, heading, copy);
      versionList.append(empty);
      return;
    }

    visible.forEach((version, index) => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "version-history-item" +
        (version.id === selectedVersionId ? " is-selected" : "");
      button.dataset.versionId = version.id;
      button.setAttribute("aria-pressed", String(version.id === selectedVersionId));

      const marker = document.createElement("span");
      marker.className = "version-history-marker marker-" + version.kind;

      const copy = document.createElement("span");
      copy.className = "version-history-item-copy";
      const name = document.createElement("strong");
      name.textContent = version.label || typeNames[version.kind] || "نسخه سند";
      const meta = document.createElement("small");
      meta.textContent = (typeNames[version.kind] || "نسخه سند") + " · " + formatDate(version.createdAt);
      copy.append(name, meta);

      const arrow = document.createElement("span");
      arrow.className = "version-history-item-arrow";
      arrow.textContent = "‹";
      button.append(marker, copy, arrow);
      versionList.append(button);
    });
  }

  function renderSelectedVersion() {
    const version = getSelectedVersion();
    detailEmpty.hidden = Boolean(version);
    detail.hidden = !version;
    if (!version) return;

    const text = extractText(version.html);
    const lineCount = text ? text.split("\n").filter(line => line.trim()).length : 0;
    detailType.textContent = typeNames[version.kind] || "نسخه سند";
    detailName.textContent = version.label || "نسخه ذخیره‌شده";
    detailDate.textContent = formatDate(version.createdAt);
    detailStats.replaceChildren();
    appendStat("واژه", wordCount(text));
    appendStat("نویسه", text.length);
    appendStat("بند متنی", lineCount);
    textPreview.textContent = text || "این نسخه متن قابل پیش‌نمایشی ندارد.";
    previewSection.hidden = false;
    compareSection.hidden = true;
  }

  async function refreshVersions(preferredId) {
    if (!activeDocumentId || !database) return;
    versions = await readVersions(activeDocumentId);
    if (preferredId && versions.some(item => item.id === preferredId)) {
      selectedVersionId = preferredId;
    } else if (!versions.some(item => item.id === selectedVersionId)) {
      selectedVersionId = versions[0] ? versions[0].id : null;
    }
    renderVersionList();
    renderSelectedVersion();
  }

  function addDiffLine(kind, line, index) {
    const row = document.createElement("div");
    row.className = "version-diff-line diff-" + kind;
    const sign = document.createElement("span");
    sign.className = "version-diff-sign";
    sign.textContent = kind === "added" ? "+" : kind === "removed" ? "−" : " ";
    const number = document.createElement("span");
    number.className = "version-diff-number";
    number.textContent = Number(index + 1).toLocaleString("fa-IR");
    const content = document.createElement("span");
    content.className = "version-diff-text";
    content.textContent = line || " ";
    row.append(sign, number, content);
    diffOutput.append(row);
  }

  function buildLineDiff(oldText, newText) {
    const oldLines = oldText ? oldText.split("\n") : [];
    const newLines = newText ? newText.split("\n") : [];
    const n = oldLines.length;
    const m = newLines.length;
    const result = [];

    if (n * m > 180000) {
      let prefix = 0;
      while (prefix < n && prefix < m && oldLines[prefix] === newLines[prefix]) {
        result.push({ kind: "same", line: oldLines[prefix] });
        prefix++;
      }
      let suffix = 0;
      while (suffix < n - prefix && suffix < m - prefix &&
          oldLines[n - 1 - suffix] === newLines[m - 1 - suffix]) suffix++;
      for (let i = prefix; i < n - suffix; i++) result.push({ kind: "removed", line: oldLines[i] });
      for (let i = prefix; i < m - suffix; i++) result.push({ kind: "added", line: newLines[i] });
      for (let i = suffix; i > 0; i--) result.push({ kind: "same", line: oldLines[n - i] });
      return result;
    }

    const table = Array.from({ length: n + 1 }, () => new Uint32Array(m + 1));
    for (let i = n - 1; i >= 0; i--) {
      for (let j = m - 1; j >= 0; j--) {
        table[i][j] = oldLines[i] === newLines[j]
          ? table[i + 1][j + 1] + 1
          : Math.max(table[i + 1][j], table[i][j + 1]);
      }
    }

    let i = 0;
    let j = 0;
    while (i < n && j < m) {
      if (oldLines[i] === newLines[j]) {
        result.push({ kind: "same", line: oldLines[i] });
        i++;
        j++;
      } else if (table[i + 1][j] >= table[i][j + 1]) {
        result.push({ kind: "removed", line: oldLines[i++] });
      } else {
        result.push({ kind: "added", line: newLines[j++] });
      }
    }
    while (i < n) result.push({ kind: "removed", line: oldLines[i++] });
    while (j < m) result.push({ kind: "added", line: newLines[j++] });
    return result;
  }

  async function compareSelectedVersion() {
    const version = getSelectedVersion();
    if (!version || !bridge) return;
    setStatus("در حال آماده‌سازی مقایسه…");
    compareButton.disabled = true;
    try {
      await bridge.flush();
      const current = bridge.getSnapshot();
      const before = extractText(version.html);
      const after = extractText(current.html);
      const diff = buildLineDiff(before, after);
      const removed = diff.filter(item => item.kind === "removed").length;
      const added = diff.filter(item => item.kind === "added").length;
      diffOutput.replaceChildren();

      const summary = document.createElement("div");
      summary.className = "version-diff-summary";
      summary.textContent = added.toLocaleString("fa-IR") +
        " بخش اضافه‌شده · " + removed.toLocaleString("fa-IR") + " بخش حذف‌شده";
      diffOutput.append(summary);

      if (!added && !removed) {
        const same = document.createElement("p");
        same.className = "version-diff-same";
        same.textContent = "متن این نسخه با سند فعلی یکسان است.";
        diffOutput.append(same);
      } else {
        diff.slice(0, 320).forEach((item, index) => addDiffLine(item.kind, item.line, index));
        if (diff.length > 320) {
          const note = document.createElement("p");
          note.className = "version-diff-limit";
          note.textContent = "برای حفظ سرعت نمایش، فقط ۳۲۰ ردیف نخست نمایش داده شده‌اند.";
          diffOutput.append(note);
        }
      }

      previewSection.hidden = true;
      compareSection.hidden = false;
      setStatus("مقایسه بر اساس متن استخراج‌شده از دو نسخه انجام شد.", "success");
    } catch (error) {
      console.error("Pixel Writer: version comparison failed.", error);
      setStatus("مقایسه نسخه‌ها انجام نشد.", "error");
    } finally {
      compareButton.disabled = false;
    }
  }

  async function restoreSelectedVersion() {
    const version = getSelectedVersion();
    if (!version || !bridge || isBusy) return;
    const approved = window.confirm(
      "نسخه «" + (version.label || typeNames[version.kind]) +
      "» جایگزین محتوای فعلی سند شود؟ قبل از این کار، یک نسخه پشتیبان از وضعیت فعلی ثبت می‌شود."
    );
    if (!approved) return;

    isBusy = true;
    restoreButton.disabled = true;
    compareButton.disabled = true;
    setStatus("در حال ساخت نسخه پشتیبان و بازیابی…");
    try {
      const saved = await bridge.flush();
      if (!saved) throw new Error("ذخیره وضعیت فعلی پیش از بازیابی ناموفق بود.");
      const current = bridge.getSnapshot();
      if (!sameSnapshot(current, version)) {
        const latest = versions[0] || null;
        if (!sameSnapshot(current, latest)) {
          await createVersion(current, "safety", "پشتیبان پیش از بازیابی");
        }
      } else {
        setStatus("سند از قبل همین نسخه را دارد.", "normal");
        return;
      }

      const restored = await bridge.restore(version);
      if (!restored) throw new Error("ذخیره سند بازیابی‌شده ناموفق بود.");
      const restoredSnapshot = bridge.getSnapshot();
      await createVersion(
        restoredSnapshot,
        "restore",
        "بازیابی: " + (version.label || typeNames[version.kind])
      );
      await refreshVersions();
      setStatus("نسخه با موفقیت بازیابی شد؛ پشتیبان وضعیت قبلی هم محفوظ است.", "success");
    } catch (error) {
      console.error("Pixel Writer: restoring a version failed.", error);
      setStatus(error.message || "بازیابی نسخه ناموفق بود.", "error");
    } finally {
      isBusy = false;
      restoreButton.disabled = false;
      compareButton.disabled = false;
    }
  }

  async function showHistory() {
    if (!bridge || !activeDocumentId) return;
    if (!dialog.open) dialog.showModal();
    setStatus("در حال به‌روزرسانی تاریخچه…");
    try {
      await bridge.flush();
      await refreshVersions();
      setStatus("نسخه خودکار هنگام ویرایش، هر ۲ دقیقه ثبت می‌شود؛ همه‌چیز محلی است.");
    } catch (error) {
      console.error("Pixel Writer: history could not be opened.", error);
      setStatus("بارگذاری تاریخچه ناموفق بود.", "error");
    }
  }

  async function saveManualVersion(event) {
    event.preventDefault();
    if (!bridge || !activeDocumentId || isBusy) return;
    const label = saveNameInput.value.trim().slice(0, 70) || "نسخه دستی";
    isBusy = true;
    const submit = saveForm.querySelector('[type="submit"]');
    submit.disabled = true;
    setStatus("در حال ثبت نسخه…");
    try {
      const saved = await bridge.flush();
      if (!saved) throw new Error("ابتدا باید سند فعلی با موفقیت ذخیره شود.");
      await createVersion(bridge.getSnapshot(), "manual", label);
      saveForm.hidden = true;
      saveNameInput.value = "";
      setStatus("نسخه «" + label + "» ثبت شد.", "success");
    } catch (error) {
      console.error("Pixel Writer: manual version creation failed.", error);
      setStatus(error.message || "ثبت نسخه ناموفق بود.", "error");
    } finally {
      isBusy = false;
      submit.disabled = false;
    }
  }

  async function activateDocument(documentId) {
    activeDocumentId = documentId || null;
    selectedVersionId = null;
    versions = [];
    renderVersionList();
    renderSelectedVersion();
    activationToken++;
    const token = activationToken;
    openButton.disabled = !activeDocumentId || !database;
    if (!activeDocumentId || !database) {
      versions = [];
      renderVersionList();
      renderSelectedVersion();
      return;
    }

    try {
      const existing = await readVersions(activeDocumentId);
      if (token !== activationToken) return;
      if (!existing.length && bridge) {
        const snapshot = bridge.getSnapshot();
        if (snapshot && snapshot.id === activeDocumentId) {
          await createVersion(snapshot, "initial", "نسخه آغازین", "version-initial-" + activeDocumentId);
        }
      }
      if (token !== activationToken) return;
      await refreshVersions();
      if (dialog.open) setStatus("تاریخچه سند آماده است.");
    } catch (error) {
      console.error("Pixel Writer: could not initialize document history.", error);
      setStatus("تاریخچه این سند در دسترس نیست.", "error");
    }
  }

  async function onDocumentSaved(snapshot) {
    if (isBusy || !snapshot || !activeDocumentId || snapshot.id !== activeDocumentId) return;
    try {
      const current = await readVersions(activeDocumentId);
      if (!current.length) {
        await createVersion(snapshot, "initial", "نسخه آغازین", "version-initial-" + activeDocumentId);
        return;
      }
      const latest = current[0];
      if (sameSnapshot(snapshot, latest)) return;
      if (Date.now() - Number(latest.createdAt || 0) < AUTO_VERSION_INTERVAL) return;
      const previousSelection = selectedVersionId;
      await createVersion(snapshot, "auto", "ذخیره خودکار");
      if (dialog.open) {
        await refreshVersions(previousSelection);
        setStatus("یک نقطه بازیابی خودکار ثبت شد.", "success");
      }
    } catch (error) {
      console.error("Pixel Writer: automatic version snapshot failed.", error);
      if (dialog.open) setStatus("ثبت نسخه خودکار انجام نشد؛ ذخیره سند همچنان برقرار است.", "error");
    }
  }

  async function deleteDocument(documentId) {
    if (!database || !documentId) return;
    const records = await readVersions(documentId);
    await deleteVersionIds(records.map(item => item.id));
    if (documentId === activeDocumentId) {
      versions = [];
      selectedVersionId = null;
      renderVersionList();
      renderSelectedVersion();
    }
  }

  function bindEvents() {
    openButton.addEventListener("click", showHistory);
    closeButton.addEventListener("click", () => dialog.close());
    createButton.addEventListener("click", () => {
      saveForm.hidden = false;
      saveNameInput.focus();
    });
    cancelSaveButton.addEventListener("click", () => {
      saveForm.hidden = true;
      saveNameInput.value = "";
      createButton.focus();
    });
    saveForm.addEventListener("submit", saveManualVersion);
    compareButton.addEventListener("click", compareSelectedVersion);
    restoreButton.addEventListener("click", restoreSelectedVersion);
    closeCompareButton.addEventListener("click", () => {
      compareSection.hidden = true;
      previewSection.hidden = false;
    });

    filterButtons.forEach(button => {
      button.addEventListener("click", () => {
        activeFilter = button.dataset.versionFilter || "all";
        const visible = visibleVersions();
        if (!visible.some(item => item.id === selectedVersionId)) {
          selectedVersionId = visible[0] ? visible[0].id : null;
        }
        renderVersionList();
        renderSelectedVersion();
      });
    });

    versionList.addEventListener("click", event => {
      const button = event.target.closest("[data-version-id]");
      if (!button) return;
      selectedVersionId = button.dataset.versionId;
      renderVersionList();
      renderSelectedVersion();
    });

    dialog.addEventListener("click", event => {
      if (event.target === dialog) dialog.close();
    });
  }

  const api = {
    connect(nextBridge) {
      bridge = nextBridge;
      database = nextBridge && nextBridge.database;
      openButton.disabled = !database;
    },
    activateDocument,
    onDocumentSaved,
    deleteDocument
  };

  bindEvents();
  window.pixelWriterVersionHistory = api;
  window.dispatchEvent(new Event("pixelwriterhistoryready"));
})();