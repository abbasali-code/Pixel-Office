
(() => {
  "use strict";

  const editor = document.getElementById("writingArea");
  const toolbar = document.querySelector(".editor-toolbar");
  if (!editor || !toolbar) return;

  const foldButton = document.getElementById("pwInsertFoldButton");
  const imageButton = document.getElementById("pwInsertImageButton");
  const imageInput = document.getElementById("pwImageInput");
  const frameButton = document.getElementById("pwImageFrameButton");
  const frameMenu = document.getElementById("pwImageFrameMenu");
  const tableButton = document.getElementById("pwInsertTableButton");
  const tableDialog = document.getElementById("pwTableDialog");
  const tableForm = document.getElementById("pwTableForm");
  const styleButton = document.getElementById("pwTextStyleButton");
  const styleMenu = document.getElementById("pwTextStyleMenu");
  const presetStyleList = document.getElementById("pwPresetStyleList");
  const customStyleList = document.getElementById("pwCustomStyleList");
  const createStyleButton = document.getElementById("pwCreateStyleButton");
  const styleDialog = document.getElementById("pwCreateStyleDialog");
  const styleForm = document.getElementById("pwCreateStyleForm");
  const styleStatus = document.getElementById("pwTextStyleStatus");
  if (!foldButton || !imageButton || !imageInput || !frameButton ||
      !frameMenu || !tableButton || !tableDialog || !tableForm ||
      !styleButton || !styleMenu || !presetStyleList || !customStyleList ||
      !createStyleButton || !styleDialog || !styleForm) return;

  const STYLE_STORAGE_KEY = "pixel-writer-custom-text-styles-v1";
  const frameClasses = [
    "pw-image-frame--plain",
    "pw-image-frame--double",
    "pw-image-frame--rounded",
    "pw-image-frame--shadow",
    "pw-image-frame--polaroid",
    "pw-image-frame--dashed"
  ];

  const presetStyles = {
    title: {
      label: "عنوان اصلی",
      css: { fontSize: "28px", fontWeight: "800", color: "#282923", lineHeight: "1.5" }
    },
    heading: {
      label: "تیتر بخش",
      css: { fontSize: "21px", fontWeight: "750", color: "#62501e", lineHeight: "1.6" }
    },
    subtitle: {
      label: "زیرعنوان",
      css: { fontSize: "15px", fontWeight: "600", color: "#77766d" }
    },
    quote: {
      label: "نقل‌قول",
      css: { fontStyle: "italic", color: "#65645b", backgroundColor: "#f7f6f0", padding: "2px 7px", borderRadius: "4px" }
    },
    highlight: {
      label: "تأکید",
      css: { fontWeight: "700", color: "#705415", backgroundColor: "#fff1bd", padding: "1px 4px", borderRadius: "4px" }
    },
    inlineCode: {
      label: "کد درون‌متنی",
      css: { fontFamily: "'Roboto Mono', Consolas, monospace", fontSize: "0.92em", color: "#38534a", backgroundColor: "#eef3ef", padding: "2px 5px", borderRadius: "5px", direction: "ltr" }
    }
  };

  let savedRange = null;
  let selectedImage = null;
  let customStyles = readCustomStyles();

  function readCustomStyles() {
    try {
      const value = JSON.parse(localStorage.getItem(STYLE_STORAGE_KEY) || "[]");
      return Array.isArray(value) ? value.filter(item =>
        item && typeof item.id === "string" &&
        typeof item.name === "string" && item.css &&
        typeof item.css === "object"
      ).slice(0, 40) : [];
    } catch {
      return [];
    }
  }

  function persistCustomStyles() {
    try {
      localStorage.setItem(STYLE_STORAGE_KEY, JSON.stringify(customStyles));
    } catch (error) {
      console.warn("Pixel Writer: custom styles could not be saved.", error);
      if (styleStatus) styleStatus.textContent = "ذخیره استایل‌ها در این مرورگر ممکن نشد.";
    }
  }

  function insideEditor(node) {
    return Boolean(node && (node === editor || editor.contains(node)));
  }

  function saveSelection() {
    const selection = window.getSelection();
    if (!selection || !selection.rangeCount) return;
    const range = selection.getRangeAt(0);
    if (insideEditor(range.startContainer) && insideEditor(range.endContainer)) {
      savedRange = range.cloneRange();
    }
  }

  function getSelectionRange() {
    const selection = window.getSelection();
    if (selection && selection.rangeCount) {
      const current = selection.getRangeAt(0);
      if (insideEditor(current.startContainer) && insideEditor(current.endContainer)) {
        savedRange = current.cloneRange();
        return current.cloneRange();
      }
    }

    if (savedRange && insideEditor(savedRange.startContainer) &&
        insideEditor(savedRange.endContainer)) {
      return savedRange.cloneRange();
    }
    return null;
  }

  function endOfDocumentRange() {
    const contents = editor.querySelectorAll(
      ":scope > .writer-page > .writer-page-content"
    );
    const content = contents[contents.length - 1];
    if (!content) return null;
    const range = document.createRange();
    range.selectNodeContents(content);
    range.collapse(false);
    return range;
  }

  function normalizeInsertionRange(range) {
    if (!range) return null;
    const node = range.endContainer;
    const element = node.nodeType === Node.ELEMENT_NODE ? node : node.parentElement;
    if (!element) return range;

    const protectedBlock = element.closest(
      ".pw-smart-block, .pw-image-frame, table, .pw-fold-section"
    );
    if (protectedBlock && editor.contains(protectedBlock)) {
      range.selectNode(protectedBlock);
      range.collapse(false);
      return range;
    }

    const paragraph = element.closest(
      "p, h1, h2, h3, h4, h5, h6, blockquote, li"
    );
    if (paragraph && editor.contains(paragraph) &&
        !paragraph.closest(".pw-smart-block, .pw-fold-section")) {
      range.setStartAfter(paragraph);
      range.collapse(true);
    }
    return range;
  }

  function dispatchBefore(inputType = "insertFromPaste") {
    return editor.dispatchEvent(new InputEvent("beforeinput", {
      bubbles: true,
      cancelable: true,
      inputType,
      data: null
    }));
  }

  function dispatchInput(inputType = "insertFromPaste") {
    editor.dispatchEvent(new InputEvent("input", {
      bubbles: true,
      inputType,
      data: null
    }));
    if (window.pixelWriterPagination) {
      requestAnimationFrame(() => window.pixelWriterPagination.paginate());
    }
  }

  function setCaret(node, offset = 0) {
    if (!node || !node.isConnected) return;
    editor.focus({ preventScroll: true });
    const selection = window.getSelection();
    if (!selection) return;
    const range = document.createRange();
    const max = node.nodeType === Node.TEXT_NODE
      ? (node.nodeValue || "").length
      : node.childNodes.length;
    range.setStart(node, Math.min(Math.max(0, offset), max));
    range.collapse(true);
    selection.removeAllRanges();
    selection.addRange(range);
    savedRange = range.cloneRange();
  }

  function appendCaretLine(node) {
    const line = document.createTextNode("\n");
    node.parentNode.insertBefore(line, node.nextSibling);
    setCaret(line, 1);
  }

  function splitTextBlockAtCaret(range) {
    const node = range.startContainer;
    const element = node.nodeType === Node.ELEMENT_NODE ? node : node.parentElement;
    const block = element && element.closest(
      "p, h1, h2, h3, h4, h5, h6, blockquote, li"
    );
    if (!block || !editor.contains(block) ||
        block.closest(".pw-smart-block, .pw-fold-section, table")) return range;

    const tailRange = document.createRange();
    try {
      tailRange.setStart(range.startContainer, range.startOffset);
      tailRange.setEnd(block, block.childNodes.length);
    } catch {
      return range;
    }

    const tail = tailRange.extractContents();
    if (tail.childNodes.length) {
      const continuation = block.cloneNode(false);
      continuation.append(tail);
      block.parentNode.insertBefore(continuation, block.nextSibling);
    }

    const insertion = document.createRange();
    insertion.setStartAfter(block);
    insertion.collapse(true);
    return insertion;
  }

  function insertNodeAtSelection(node, options = {}) {
    let range = getSelectionRange() || endOfDocumentRange();
    range = normalizeInsertionRange(range);
    if (!range || !dispatchBefore(options.inputType || "insertFromPaste")) return false;

    try {
      range.deleteContents();
      range.collapse(true);
      range = splitTextBlockAtCaret(range);
      range.insertNode(node);
      if (options.caretInside) {
        options.caretInside();
      } else {
        appendCaretLine(node);
      }
      dispatchInput(options.inputType || "insertFromPaste");
      return true;
    } catch (error) {
      console.error("Pixel Writer: insert failed.", error);
      return false;
    }
  }

  function makeButton(className, text, action, label) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = className;
    button.textContent = text;
    button.dataset.pwAction = action;
    button.setAttribute("aria-label", label || text);
    button.title = label || text;
    return button;
  }

  function closeMenus(except) {
    [frameMenu, styleMenu].forEach(menu => {
      if (menu !== except) menu.hidden = true;
    });
    if (except !== frameMenu) frameButton.setAttribute("aria-expanded", "false");
    if (except !== styleMenu) styleButton.setAttribute("aria-expanded", "false");
  }

  function createFoldSection() {
    const section = document.createElement("section");
    section.className = "pw-fold-section";
    section.setAttribute("contenteditable", "false");
    section.setAttribute("aria-label", "بخش تاشو");

    const heading = document.createElement("div");
    heading.className = "pw-fold-heading";

    const toggle = makeButton("pw-fold-toggle", "⌄", "toggle-fold", "جمع یا باز کردن بخش");
    toggle.setAttribute("aria-expanded", "true");

    const title = document.createElement("span");
    title.className = "pw-fold-title";
    title.textContent = "عنوان بخش جدید";
    title.setAttribute("contenteditable", "true");
    title.setAttribute("dir", "auto");
    title.setAttribute("spellcheck", "true");

    heading.append(toggle, title);

    const body = document.createElement("div");
    body.className = "pw-fold-body";
    body.setAttribute("contenteditable", "true");
    body.setAttribute("dir", "auto");
    body.setAttribute("spellcheck", "true");

    const paragraph = document.createElement("p");
    paragraph.textContent = "متن این بخش را اینجا بنویسید...";
    body.append(paragraph);
    section.append(heading, body);

    return { section, body, paragraph };
  }

  foldButton.addEventListener("pointerdown", event => {
    saveSelection();
    event.preventDefault();
  });
  foldButton.addEventListener("click", () => {
    const created = createFoldSection();
    const ok = insertNodeAtSelection(created.section, {
      caretInside: () => {
        const text = created.paragraph.firstChild;
        if (text && text.nodeType === Node.TEXT_NODE) {
          const range = document.createRange();
          range.selectNodeContents(text);
          const selection = window.getSelection();
          editor.focus({ preventScroll: true });
          selection.removeAllRanges();
          selection.addRange(range);
          savedRange = range.cloneRange();
        }
      }
    });
    if (ok) closeMenus();
  });

  editor.addEventListener("click", event => {
    const button = event.target.closest('[data-pw-action="toggle-fold"]');
    if (!button || !editor.contains(button)) return;

    event.preventDefault();
    const section = button.closest(".pw-fold-section");
    const body = section && section.querySelector(".pw-fold-body");
    if (!section || !body || !dispatchBefore("insertFromPaste")) return;

    const collapsed = !section.classList.contains("is-collapsed");
    section.classList.toggle("is-collapsed", collapsed);
    body.hidden = collapsed;
    button.textContent = collapsed ? "›" : "⌄";
    button.setAttribute("aria-expanded", String(!collapsed));
    dispatchInput("insertFromPaste");
  });

  function clearImageSelection() {
    if (selectedImage) selectedImage.classList.remove("is-selected");
    selectedImage = null;
    frameButton.disabled = true;
    frameMenu.hidden = true;
    frameButton.setAttribute("aria-expanded", "false");
  }

  editor.addEventListener("click", event => {
    const frame = event.target.closest(".pw-image-frame");
    if (frame && editor.contains(frame)) {
      if (selectedImage && selectedImage !== frame) {
        selectedImage.classList.remove("is-selected");
      }
      selectedImage = frame;
      selectedImage.classList.add("is-selected");
      frameButton.disabled = false;
      return;
    }
    if (!event.target.closest(".pw-fold-section")) clearImageSelection();
  });

  function loadImageFile(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ""));
      reader.onerror = () => reject(reader.error || new Error("خواندن تصویر ناموفق بود."));
      reader.readAsDataURL(file);
    });
  }

  imageButton.addEventListener("pointerdown", event => {
    saveSelection();
    event.preventDefault();
  });
  imageButton.addEventListener("click", () => imageInput.click());

  imageInput.addEventListener("change", async () => {
    const file = imageInput.files && imageInput.files[0];
    imageInput.value = "";
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      alert("لطفاً یک فایل تصویری انتخاب کن.");
      return;
    }
    if (file.size > 8 * 1024 * 1024) {
      alert("حجم تصویر باید کمتر از ۸ مگابایت باشد.");
      return;
    }

    try {
      clearImageSelection();
      const src = await loadImageFile(file);
      const figure = document.createElement("figure");
      figure.className = "pw-image-frame pw-image-frame--plain";
      figure.setAttribute("contenteditable", "false");
      figure.setAttribute("role", "group");
      figure.setAttribute("aria-label", "تصویر سند");

      const image = document.createElement("img");
      image.src = src;
      image.alt = file.name.replace(/\.[^.]+$/u, "") || "تصویر سند";
      image.loading = "lazy";
      figure.append(image);

      if (insertNodeAtSelection(figure)) {
        selectedImage = figure;
        frameButton.disabled = false;
      }
    } catch (error) {
      console.error("Pixel Writer: image load failed.", error);
      alert("خواندن تصویر با مشکل مواجه شد.");
    }
  });

  frameButton.addEventListener("pointerdown", event => event.preventDefault());
  frameButton.addEventListener("click", () => {
    if (!selectedImage || !editor.contains(selectedImage)) {
      frameButton.disabled = true;
      return;
    }
    const opening = frameMenu.hidden;
    closeMenus(opening ? frameMenu : null);
    frameMenu.hidden = !opening;
    frameButton.setAttribute("aria-expanded", String(opening));
  });

  frameMenu.querySelectorAll("[data-pw-frame]").forEach(button => {
    button.addEventListener("pointerdown", event => event.preventDefault());
    button.addEventListener("click", () => {
      if (!selectedImage || !editor.contains(selectedImage)) return;
      if (!dispatchBefore("insertFromPaste")) return;
      selectedImage.classList.remove("is-selected");
      selectedImage.classList.remove(...frameClasses);
      selectedImage.classList.add("pw-image-frame--" + button.dataset.pwFrame);
      dispatchInput("insertFromPaste");
      frameMenu.hidden = true;
      frameButton.setAttribute("aria-expanded", "false");
    });
  });

  function createTable(rows, columns) {
    const table = document.createElement("table");
    table.className = "pw-writer-table";
    table.setAttribute("aria-label", "جدول سند");
    table.setAttribute("dir", "auto");

    const tbody = document.createElement("tbody");
    for (let rowIndex = 0; rowIndex < rows; rowIndex++) {
      const row = document.createElement("tr");
      for (let columnIndex = 0; columnIndex < columns; columnIndex++) {
        const cell = document.createElement(rowIndex === 0 ? "th" : "td");
        cell.setAttribute("contenteditable", "true");
        cell.setAttribute("dir", "auto");
        cell.textContent = rowIndex === 0
          ? "عنوان " + (columnIndex + 1)
          : "";
        row.append(cell);
      }
      tbody.append(row);
    }
    table.append(tbody);
    return table;
  }

  tableButton.addEventListener("pointerdown", event => {
    saveSelection();
    event.preventDefault();
  });
  tableButton.addEventListener("click", () => {
    if (typeof tableDialog.showModal === "function") tableDialog.showModal();
    else tableDialog.setAttribute("open", "");
  });

  tableForm.addEventListener("submit", event => {
    event.preventDefault();
    const rows = Math.min(12, Math.max(2,
      Number(document.getElementById("pwTableRows").value) || 3));
    const columns = Math.min(8, Math.max(1,
      Number(document.getElementById("pwTableColumns").value) || 3));
    const table = createTable(rows, columns);
    if (insertNodeAtSelection(table)) tableDialog.close();
  });

  function applyTextStyle(style, styleId) {
    const range = getSelectionRange();
    if (!range || range.collapsed) {
      if (styleStatus) styleStatus.textContent = "اول متن موردنظرت را انتخاب کن، بعد استایل را اعمال کن.";
      return false;
    }
    if (!dispatchBefore("insertFromPaste")) return false;

    const root = range.commonAncestorContainer;
    const walker = root.nodeType === Node.TEXT_NODE
      ? null
      : document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    const nodes = root.nodeType === Node.TEXT_NODE
      ? [root]
      : (() => {
          const list = [];
          let node;
          while ((node = walker.nextNode())) {
            if (range.intersectsNode(node)) list.push(node);
          }
          return list;
        })();

    const wrapped = [];
    nodes.reverse().forEach(node => {
      if (!node.parentNode || !node.parentElement || !node.parentElement.isContentEditable) return;

      const start = node === range.startContainer ? range.startOffset : 0;
      const end = node === range.endContainer ? range.endOffset : node.length;
      if (end <= start || start < 0 || end > node.length) return;

      const selected = start > 0 ? node.splitText(start) : node;
      if (end - start < selected.length) selected.splitText(end - start);

      const span = document.createElement("span");
      span.className = "pw-text-style";
      if (styleId) span.dataset.userStyleId = styleId;
      Object.entries(style).forEach(([key, value]) => {
        span.style[key] = String(value);
      });
      selected.parentNode.insertBefore(span, selected);
      span.append(selected);
      wrapped.push(span);
    });

    if (!wrapped.length) {
      if (styleStatus) styleStatus.textContent = "این بخش متن قابل قالب‌بندی ندارد.";
      return false;
    }

    wrapped.sort((a, b) => {
      const position = a.compareDocumentPosition(b);
      return position & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1;
    });
    const selection = window.getSelection();
    if (selection) {
      const nextRange = document.createRange();
      nextRange.setStartBefore(wrapped[0]);
      nextRange.setEndAfter(wrapped[wrapped.length - 1]);
      selection.removeAllRanges();
      selection.addRange(nextRange);
      savedRange = nextRange.cloneRange();
    }

    dispatchInput("insertFromPaste");
    if (styleStatus) styleStatus.textContent = "استایل روی متن انتخاب‌شده اعمال شد.";
    closeMenus();
    return true;
  }

  function createStyleMenuButton(label, style, id) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "pw-style-option";
    button.textContent = label;
    button.dataset.pwApplyStyle = id || "";
    Object.entries(style).forEach(([key, value]) => {
      button.style[key] = String(value);
    });
    button.addEventListener("pointerdown", event => event.preventDefault());
    button.addEventListener("click", () => applyTextStyle(style, id));
    return button;
  }

  Object.entries(presetStyles).forEach(([key, value]) => {
    presetStyleList.append(createStyleMenuButton(value.label, value.css, key));
  });

  function renderCustomStyles() {
    customStyleList.replaceChildren();
    if (!customStyles.length) {
      const empty = document.createElement("p");
      empty.className = "pw-style-empty";
      empty.textContent = "هنوز استایل اختصاصی نساخته‌ای.";
      customStyleList.append(empty);
      return;
    }

    customStyles.forEach(style => {
      customStyleList.append(createStyleMenuButton(
        style.name,
        style.css,
        style.id
      ));
    });
  }

  renderCustomStyles();

  styleButton.addEventListener("pointerdown", event => {
    saveSelection();
    event.preventDefault();
  });
  styleButton.addEventListener("click", () => {
    const opening = styleMenu.hidden;
    closeMenus(opening ? styleMenu : null);
    styleMenu.hidden = !opening;
    styleButton.setAttribute("aria-expanded", String(opening));
  });

  createStyleButton.addEventListener("pointerdown", event => event.preventDefault());
  createStyleButton.addEventListener("click", () => {
    styleMenu.hidden = true;
    styleButton.setAttribute("aria-expanded", "false");
    if (typeof styleDialog.showModal === "function") styleDialog.showModal();
    else styleDialog.setAttribute("open", "");
  });

  styleForm.addEventListener("submit", event => {
    event.preventDefault();
    const name = document.getElementById("pwStyleName").value.trim();
    if (!name) {
      document.getElementById("pwStyleName").focus();
      return;
    }

    const fontSize = Math.min(48, Math.max(10,
      Number(document.getElementById("pwStyleSize").value) || 16));
    const color = document.getElementById("pwStyleColor").value;
    const background = document.getElementById("pwStyleBackground").value;
    const bold = document.getElementById("pwStyleBold").checked;
    const italic = document.getElementById("pwStyleItalic").checked;
    const underline = document.getElementById("pwStyleUnderline").checked;

    const css = {
      fontSize: fontSize + "px",
      color,
      backgroundColor: background
    };
    if (bold) css.fontWeight = "700";
    if (italic) css.fontStyle = "italic";
    if (underline) css.textDecoration = "underline";

    const style = {
      id: "custom-" + Date.now().toString(36),
      name: name.slice(0, 32),
      css
    };
    customStyles = [style, ...customStyles.filter(item => item.name !== style.name)].slice(0, 40);
    persistCustomStyles();
    renderCustomStyles();
    styleDialog.close();
    applyTextStyle(css, style.id);
  });

  document.querySelectorAll("[data-pw-close-dialog]").forEach(button => {
    button.addEventListener("click", () => {
      const dialog = button.closest("dialog");
      if (dialog) dialog.close();
    });
  });

  toolbar.addEventListener("pointerdown", event => {
    if (selectedImage &&
        !event.target.closest("#pwImageFrameButton, #pwImageFrameMenu")) {
      selectedImage.classList.remove("is-selected");
    }
  });

  editor.addEventListener("beforeinput", () => {
    if (selectedImage) selectedImage.classList.remove("is-selected");
  });

  editor.addEventListener("keyup", saveSelection);
  editor.addEventListener("mouseup", saveSelection);
  editor.addEventListener("touchend", saveSelection, { passive: true });
  document.addEventListener("selectionchange", saveSelection);

  document.addEventListener("pointerdown", event => {
    if (!event.target.closest(".pw-advanced-control")) closeMenus();
  });

  function syncControls() {
    const editable = editor.getAttribute("contenteditable") === "true";
    foldButton.disabled = !editable;
    imageButton.disabled = !editable;
    tableButton.disabled = !editable;
    styleButton.disabled = !editable;
    if (!editable) clearImageSelection();
  }

  new MutationObserver(syncControls).observe(editor, {
    attributes: true,
    attributeFilter: ["contenteditable"]
  });
  syncControls();
})();