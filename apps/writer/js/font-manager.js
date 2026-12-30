(() => {
  "use strict";
  const editor = document.getElementById("writingArea");
  const control = document.getElementById("fontFamilyControl");
  if (!editor || !control) return;
  const trigger = document.getElementById("fontFamilyButton");
  const popover = document.getElementById("fontFamilyPopover");
  const closeButton = document.getElementById("fontPopoverClose");
  const builtInList = document.getElementById("builtInFontList");
  const importedList = document.getElementById("importedFontList");
  const searchInput = document.getElementById("fontSearchInput");
  const importInput = document.getElementById("fontImportInput");
  const importStatus = document.getElementById("fontImportStatus");
  const importedCount = document.getElementById("importedFontCount");
  const activeFontName = document.getElementById("activeFontName");
  const DB_NAME = "pixel-office-fonts";
  const DB_VERSION = 1;
  const STORE_NAME = "fonts";
  const MAX_FONTS = 100;
  const MAX_FILE_SIZE = 15 * 1024 * 1024;
  const DEFAULT_FONT = "Estedad";
  const builtInFonts = [
    { name: "Estedad", family: "Estedad" },
    { name: "Lalezar", family: "Lalezar" },
    { name: "Vazirmatn", family: "Vazirmatn" },
    { name: "Shabnam", family: "Shabnam" },
    { name: "Samim", family: "Samim" },
    { name: "Sahel", family: "Sahel" },
    { name: "Gandom", family: "Gandom" },
    { name: "Tanha", family: "Tanha" },
    { name: "Parastoo", family: "Parastoo" },
    { name: "Iran Nastaliq", family: "IranNastaliq" },
    { name: "Inter", family: "Inter", language: "en", sample: "The quick brown fox · 0123456789" },
    { name: "Roboto", family: "Roboto", language: "en", sample: "The quick brown fox · 0123456789" },
    { name: "Open Sans", family: "Open Sans", language: "en", sample: "The quick brown fox · 0123456789" },
    { name: "Lato", family: "Lato", language: "en", sample: "The quick brown fox · 0123456789" },
    { name: "Montserrat", family: "Montserrat", language: "en", sample: "The quick brown fox · 0123456789" },
    { name: "Poppins", family: "Poppins", language: "en", sample: "The quick brown fox · 0123456789" },
    { name: "Merriweather", family: "Merriweather", language: "en", sample: "The quick brown fox · 0123456789" },
    { name: "Playfair Display", family: "Playfair Display", language: "en", sample: "The quick brown fox · 0123456789" },
    { name: "Source Sans 3", family: "Source Sans 3", language: "en", sample: "The quick brown fox · 0123456789" },
    { name: "Roboto Mono", family: "Roboto Mono", language: "en", sample: "The quick brown fox · 0123456789" }
  ];
  let database = null;
  let savedRange = null;
  let importedFonts = [];
  const loadedFaces = new Map();

  function openDatabase() {
    return new Promise((resolve, reject) => {
      const request = indexedDB.open(DB_NAME, DB_VERSION);
      request.onupgradeneeded = () => {
        if (!request.result.objectStoreNames.contains(STORE_NAME)) request.result.createObjectStore(STORE_NAME, { keyPath: "id" });
      };
      request.onsuccess = () => {
        database = request.result;
        database.onversionchange = () => database.close();
        resolve(database);
      };
      request.onerror = () => reject(request.error || new Error("بازکردن فضای فونت‌ها ناموفق بود."));
    });
  }
  function storeRequest(mode, operation) {
    return new Promise((resolve, reject) => {
      const transaction = database.transaction(STORE_NAME, mode);
      const request = operation(transaction.objectStore(STORE_NAME));
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error || transaction.error);
    });
  }
  function setStatus(message, state = "normal") {
    importStatus.textContent = message;
    importStatus.dataset.state = state;
  }
  function openPopover() {
    popover.hidden = false;
    trigger.setAttribute("aria-expanded", "true");
    searchInput.focus();
    renderFontLists();
  }
  function closePopover() {
    popover.hidden = true;
    trigger.setAttribute("aria-expanded", "false");
  }
  function rememberEditorSelection() {
    const selection = window.getSelection();
    if (!selection || !selection.rangeCount) return;
    const range = selection.getRangeAt(0);
    if (editor.contains(range.startContainer) && editor.contains(range.endContainer)) savedRange = range.cloneRange();
  }
  function restoreEditorSelection() {
    editor.focus();
    const selection = window.getSelection();
    if (!selection) return;
    selection.removeAllRanges();
    if (savedRange && editor.contains(savedRange.startContainer) && editor.contains(savedRange.endContainer)) selection.addRange(savedRange);
    else {
      const range = document.createRange();
      range.selectNodeContents(editor);
      range.collapse(false);
      selection.addRange(range);
    }
  }
  function applyFont(font) {
    restoreEditorSelection();
    editor.dispatchEvent(new InputEvent("beforeinput", { bubbles: true, cancelable: true, inputType: "insertFromPaste" }));
    document.execCommand("fontName", false, font.family);
    editor.querySelectorAll("font[face]").forEach(node => {
      if (node.getAttribute("face") !== font.family) return;
      const span = document.createElement("span");
      span.style.fontFamily = '"' + font.family.replace(/["\\]/g, "") + '"';
      while (node.firstChild) span.append(node.firstChild);
      node.replaceWith(span);
    });
    activeFontName.textContent = font.name;
    trigger.style.fontFamily = '"' + font.family.replace(/["\\]/g, "") + '", sans-serif';
    closePopover();
    editor.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertFromPaste" }));
    rememberEditorSelection();
  }
  function makeFontOption(font, imported = false) {
    const row = document.createElement("div");
    row.className = "font-option" + (activeFontName.textContent === font.name ? " is-active" : "");
    const choose = document.createElement("button");
    choose.type = "button";
    choose.className = "font-option-copy";
    choose.style.flex = "1";
    choose.style.border = "0";
    choose.style.background = "transparent";
    choose.style.color = "inherit";
    choose.style.textAlign = font.language === "en" ? "left" : "right";
    choose.style.cursor = "pointer";
    choose.dir = font.language === "en" ? "ltr" : "rtl";
    choose.style.fontFamily = '"' + font.family + '", sans-serif';
    const name = document.createElement("span");
    name.className = "font-option-name";
    name.textContent = font.name;
    const sample = document.createElement("span");
    sample.className = "font-option-sample";
    sample.dir = font.language === "en" ? "ltr" : "rtl";
    sample.textContent = font.sample || "نمونه فارسی؛ Pixel Office ۱۲۳";
    choose.append(name, sample);
    choose.addEventListener("click", () => applyFont(font));
    row.append(choose);
    if (imported) {
      const remove = document.createElement("button");
      remove.type = "button";
      remove.className = "font-option-remove";
      remove.textContent = "×";
      remove.title = "حذف فونت";
      remove.setAttribute("aria-label", "حذف فونت " + font.name);
      remove.addEventListener("click", () => removeImportedFont(font.id));
      row.append(remove);
    }
    return row;
  }
  function makeBuiltInGroupHeading(title, count) {
    const heading = document.createElement("div");
    heading.className = "font-group-heading";
    const label = document.createElement("strong");
    label.textContent = title;
    const total = document.createElement("span");
    total.textContent = count.toLocaleString("fa-IR") + " فونت";
    heading.append(label, total);
    return heading;
  }
  function renderFontLists() {
    const query = searchInput.value.trim().toLocaleLowerCase();
    builtInList.replaceChildren();
    importedList.replaceChildren();
    const visibleBuiltIns = builtInFonts.filter(font => font.name.toLocaleLowerCase().includes(query));
    const visiblePersian = visibleBuiltIns.filter(font => font.language !== "en");
    const visibleEnglish = visibleBuiltIns.filter(font => font.language === "en");
    const visibleImported = importedFonts.filter(font => font.name.toLocaleLowerCase().includes(query));
    if (visiblePersian.length) {
      builtInList.append(makeBuiltInGroupHeading("فونت‌های فارسی", visiblePersian.length));
      visiblePersian.forEach(font => builtInList.append(makeFontOption(font)));
    }
    if (visibleEnglish.length) {
      builtInList.append(makeBuiltInGroupHeading("فونت‌های انگلیسی", visibleEnglish.length));
      visibleEnglish.forEach(font => builtInList.append(makeFontOption(font)));
    }
    visibleImported.forEach(font => importedList.append(makeFontOption(font, true)));
    if (!visibleBuiltIns.length) builtInList.innerHTML = '<p class="font-empty">فونتی پیدا نشد.</p>';
    if (!visibleImported.length) importedList.innerHTML = '<p class="font-empty">فونت واردشده‌ای وجود ندارد.</p>';
    importedCount.textContent = importedFonts.length.toLocaleString("fa-IR") + " از ۱۰۰";
  }
  async function loadImportedFont(record) {
    if (loadedFaces.has(record.id)) return loadedFaces.get(record.id);
    const buffer = await record.data.arrayBuffer();
    const face = new FontFace(record.family, buffer, { style: "normal" });
    await face.load();
    document.fonts.add(face);
    loadedFaces.set(record.id, face);
    return face;
  }
  async function refreshImportedFonts() {
    importedFonts = await storeRequest("readonly", store => store.getAll());
    importedFonts.sort((a, b) => a.name.localeCompare(b.name, "fa"));
    for (const font of importedFonts) {
      try { await loadImportedFont(font); }
      catch (error) { console.warn("Pixel Writer: imported font could not be loaded.", font.name, error); }
    }
    renderFontLists();
  }
  async function removeImportedFont(id) {
    const font = importedFonts.find(item => item.id === id);
    if (!font || !window.confirm("فونت «" + font.name + "» حذف شود؟")) return;
    await storeRequest("readwrite", store => store.delete(id));
    const face = loadedFaces.get(id);
    if (face) document.fonts.delete(face);
    loadedFaces.delete(id);
    await refreshImportedFonts();
    if (activeFontName.textContent === font.name) {
      activeFontName.textContent = DEFAULT_FONT;
      trigger.style.fontFamily = '"Estedad", sans-serif';
    }
    setStatus("فونت حذف شد؛ متن‌های وابسته با فونت جایگزین نمایش داده می‌شوند.", "success");
  }
  function createId() {
    return "font-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 9);
  }
  async function importFiles(files) {
    if (!files.length) return;
    let added = 0;
    let skipped = 0;
    for (let index = 0; index < files.length; index++) {
      const file = files[index];
      const extension = file.name.split(".").pop().toLowerCase();
      if (!["woff2", "ttf", "otf"].includes(extension) || file.size === 0 || file.size > MAX_FILE_SIZE) {
        skipped++;
        continue;
      }
      if (importedFonts.length >= MAX_FONTS) {
        skipped += files.length - index;
        break;
      }
      if (importedFonts.some(font => font.fileName.toLocaleLowerCase() === file.name.toLocaleLowerCase())) {
        skipped++;
        continue;
      }
      const id = createId();
      const family = "PixelImported_" + id.replace(/[^a-zA-Z0-9_]/g, "_");
      try {
        const buffer = await file.arrayBuffer();
        const face = new FontFace(family, buffer, { style: "normal" });
        await face.load();
        const record = {
          id, name: file.name.replace(/\.[^.]+$/, ""), fileName: file.name,
          family, format: extension, size: file.size, data: file, addedAt: Date.now()
        };
        await storeRequest("readwrite", store => store.add(record));
        document.fonts.add(face);
        loadedFaces.set(id, face);
        importedFonts.push(record);
        added++;
      } catch (error) {
        console.error("Pixel Writer: font import failed.", error);
        skipped++;
      }
    }
    renderFontLists();
    if (added && skipped) setStatus(added + " فونت اضافه شد؛ " + skipped + " فایل رد شد.", "success");
    else if (added) setStatus(added + " فونت با موفقیت اضافه شد.", "success");
    else setStatus("فونت جدیدی اضافه نشد؛ فرمت، حجم، تکراری‌بودن و سقف ۱۰۰ فونت بررسی شد.", "error");
    importInput.value = "";
  }
  trigger.addEventListener("mousedown", rememberEditorSelection);
  trigger.addEventListener("click", () => popover.hidden ? openPopover() : closePopover());
  closeButton.addEventListener("click", closePopover);
  searchInput.addEventListener("input", renderFontLists);
  importInput.addEventListener("change", () => importFiles(Array.from(importInput.files || [])));
  editor.addEventListener("keyup", rememberEditorSelection);
  editor.addEventListener("mouseup", rememberEditorSelection);
  editor.addEventListener("input", rememberEditorSelection);
  document.addEventListener("selectionchange", rememberEditorSelection);
  document.addEventListener("pointerdown", event => {
    if (!control.contains(event.target)) closePopover();
  });
  document.addEventListener("keydown", event => {
    if (event.key === "Escape") closePopover();
  });
  async function initialize() {
    try {
      await openDatabase();
      await refreshImportedFonts();
      activeFontName.textContent = DEFAULT_FONT;
      trigger.style.fontFamily = '"Estedad", sans-serif';
    } catch (error) {
      console.error("Pixel Writer: font manager initialization failed.", error);
      setStatus("مدیریت فونت در این مرورگر در دسترس نیست.", "error");
    }
  }
  initialize();
})();