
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
  const styleFont = document.getElementById("pwStyleFontFamily");
  const styleStatus = document.getElementById("pwTextStyleStatus");
  if (!foldButton || !imageButton || !imageInput || !frameButton ||
      !frameMenu || !tableButton || !tableDialog || !tableForm ||
      !styleButton || !styleMenu || !presetStyleList || !customStyleList ||
      !createStyleButton || !styleDialog || !styleForm || !styleFont) return;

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
  let selectedTable = null;
  let resizeDrag = null;
  let imageMoveDrag = null;
  let suppressImageClick = false;
  let customStyles = readCustomStyles();

  const resizeOverlay = document.createElement("div");
  resizeOverlay.className = "pw-resize-overlay";
  resizeOverlay.setAttribute("aria-hidden", "true");
  document.body.append(resizeOverlay);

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
      "p, h1, h2, h3, h4, h5, h6, blockquote"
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

    const toggle = makeButton("pw-fold-toggle", "", "toggle-fold", "جمع یا باز کردن بخش");
    toggle.setAttribute("aria-expanded", "true");
    toggle.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m7 9 5 5 5-5"/></svg>';

    const title = document.createElement("span");
    title.className = "pw-fold-title";
    title.setAttribute("contenteditable", "true");
    title.setAttribute("dir", "auto");
    title.setAttribute("spellcheck", "true");
    title.setAttribute("role", "heading");
    title.setAttribute("aria-level", "2");
    title.setAttribute("data-placeholder", "عنوان بخش جدید");
    title.setAttribute("tabindex", "0");

    const clearTitle = makeButton(
      "pw-fold-clear-title",
      "حذف تیتر",
      "clear-fold-title",
      "پاک کردن عنوان بخش"
    );

    heading.append(toggle, title, clearTitle);

    const body = document.createElement("div");
    body.className = "pw-fold-body";
    body.setAttribute("contenteditable", "true");
    body.setAttribute("dir", "auto");
    body.setAttribute("spellcheck", "true");

    const paragraph = document.createElement("p");
    paragraph.dataset.placeholder = "متن این بخش را اینجا بنویسید...";
    paragraph.setAttribute("dir", "auto");
    body.append(paragraph);
    section.append(heading, body);

    return { section, body, paragraph, title };
  }

  function focusFoldBody(section, atEnd = false) {
    const body = section && section.querySelector(".pw-fold-body");
    if (!body) return;
    let target = body.querySelector("p,div") || body;
    if (!target.firstChild) target.append(document.createTextNode(""));
    const text = target.firstChild;
    const range = document.createRange();
    if (text.nodeType === Node.TEXT_NODE) {
      range.setStart(text, atEnd ? text.length : 0);
    } else {
      range.selectNodeContents(target);
      range.collapse(!atEnd);
    }
    range.collapse(true);
    editor.focus({ preventScroll: true });
    const selection = window.getSelection();
    selection.removeAllRanges();
    selection.addRange(range);
    savedRange = range.cloneRange();
  }

  foldButton.addEventListener("pointerdown", event => {
    saveSelection();
    event.preventDefault();
  });
  foldButton.addEventListener("click", () => {
    const created = createFoldSection();
    const ok = insertNodeAtSelection(created.section, {
      caretInside: () => focusFoldBody(created.section, false)
    });
    if (ok) closeMenus();
  });

  editor.addEventListener("click", event => {
    const clearButton = event.target.closest('[data-pw-action="clear-fold-title"]');
    if (clearButton && editor.contains(clearButton)) {
      event.preventDefault();
      event.stopPropagation();
      const section = clearButton.closest(".pw-fold-section");
      const title = section && section.querySelector(".pw-fold-title");
      if (!title || !dispatchBefore("insertText")) return;
      title.textContent = "";
      title.focus({ preventScroll: true });
      const range = document.createRange();
      range.selectNodeContents(title);
      range.collapse(true);
      const selection = window.getSelection();
      selection.removeAllRanges();
      selection.addRange(range);
      savedRange = range.cloneRange();
      dispatchInput("insertText");
      return;
    }

    const toggle = event.target.closest('[data-pw-action="toggle-fold"]');
    if (!toggle || !editor.contains(toggle)) return;

    event.preventDefault();
    event.stopPropagation();
    const section = toggle.closest(".pw-fold-section");
    const body = section && section.querySelector(".pw-fold-body");
    if (!section || !body || !dispatchBefore("insertFromPaste")) return;

    const collapsed = !section.classList.contains("is-collapsed");
    if (collapsed && body.contains(document.activeElement)) {
      const title = section.querySelector(".pw-fold-title");
      if (title) {
        title.focus({ preventScroll: true });
        const range = document.createRange();
        range.selectNodeContents(title);
        range.collapse(false);
        const selection = window.getSelection();
        selection.removeAllRanges();
        selection.addRange(range);
      }
    }
    section.classList.toggle("is-collapsed", collapsed);
    body.hidden = collapsed;
    toggle.setAttribute("aria-expanded", String(!collapsed));
    dispatchInput("insertFromPaste");
  });

  editor.addEventListener("keydown", event => {
    const title = event.target.closest && event.target.closest(".pw-fold-title");
    if (!title || !editor.contains(title) || event.key !== "Enter" ||
        event.shiftKey || event.isComposing) return;
    event.preventDefault();

    const section = title.closest(".pw-fold-section");
    if (section && section.classList.contains("is-collapsed")) {
      if (!dispatchBefore("insertFromPaste")) return;
      section.classList.remove("is-collapsed");
      const body = section.querySelector(".pw-fold-body");
      const toggle = section.querySelector('[data-pw-action="toggle-fold"]');
      if (body) body.hidden = false;
      if (toggle) toggle.setAttribute("aria-expanded", "true");
      dispatchInput("insertFromPaste");
    }
    focusFoldBody(section, false);
  });

  function clearResizeSelection() {
    selectedImage = null;
    selectedTable = null;
    resizeOverlay.replaceChildren();
    frameButton.disabled = true;
    frameMenu.hidden = true;
    frameButton.setAttribute("aria-expanded", "false");
  }

  function clearImageSelection() {
    clearResizeSelection();
  }

  function createResizeHandle(kind, position, index, style) {
    const handle = document.createElement("button");
    handle.type = "button";
    handle.className = "pw-resize-handle " + kind + " " + position;
    handle.dataset.resizeKind = kind;
    if (index !== undefined) handle.dataset.resizeIndex = String(index);
    handle.setAttribute("aria-label", kind === "pw-image-resize"
      ? "تغییر اندازه تصویر"
      : kind === "pw-table-col-resize"
        ? "تغییر عرض ستون"
        : "تغییر ارتفاع سطر");
    Object.assign(handle.style, style);
    resizeOverlay.append(handle);
    return handle;
  }

  function renderImageResizeHandles() {
    if (!selectedImage || !editor.contains(selectedImage)) return;
    const rect = selectedImage.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const points = {
      nw: [rect.left, rect.top],
      n: [rect.left + rect.width / 2, rect.top],
      ne: [rect.right, rect.top],
      e: [rect.right, rect.top + rect.height / 2],
      se: [rect.right, rect.bottom],
      s: [rect.left + rect.width / 2, rect.bottom],
      sw: [rect.left, rect.bottom],
      w: [rect.left, rect.top + rect.height / 2]
    };
    Object.entries(points).forEach(([position, point]) => {
      createResizeHandle(
        "pw-image-resize",
        position,
        undefined,
        { left: point[0] + "px", top: point[1] + "px" }
      );
    });
  }

  function renderTableResizeHandles() {
    if (!selectedTable || !editor.contains(selectedTable)) return;
    const rect = selectedTable.getBoundingClientRect();
    const rows = Array.from(selectedTable.rows);
    if (!rows.length) return;

    const firstCells = Array.from(rows[0].cells);
    for (let index = 0; index < firstCells.length - 1; index++) {
      const a = firstCells[index].getBoundingClientRect();
      const b = firstCells[index + 1].getBoundingClientRect();
      const leftCellIndex = (a.left + a.right) / 2 < (b.left + b.right) / 2
        ? index
        : index + 1;
      const boundaryX = leftCellIndex === index
        ? (a.right + b.left) / 2
        : (b.right + a.left) / 2;
      createResizeHandle(
        "pw-table-col-resize",
        "column",
        index,
        {
          left: boundaryX + "px",
          top: (rect.top + rect.height / 2) + "px"
        }
      );
    }

    for (let index = 0; index < rows.length - 1; index++) {
      const a = rows[index].getBoundingClientRect();
      const b = rows[index + 1].getBoundingClientRect();
      const boundaryY = (a.bottom + b.top) / 2;
      createResizeHandle(
        "pw-table-row-resize",
        "row",
        index,
        {
          left: (rect.left + rect.width / 2) + "px",
          top: boundaryY + "px"
        }
      );
    }
  }

  function renderResizeHandles() {
    if (resizeDrag) return;
    if (selectedImage && !editor.contains(selectedImage)) selectedImage = null;
    if (selectedTable && !editor.contains(selectedTable)) selectedTable = null;
    resizeOverlay.replaceChildren();
    if (selectedImage) renderImageResizeHandles();
    else if (selectedTable) renderTableResizeHandles();
    else frameButton.disabled = true;
  }

  function selectImage(frame) {
    selectedTable = null;
    selectedImage = frame;
    frameButton.disabled = false;
    renderResizeHandles();
  }

  function selectTable(table) {
    selectedImage = null;
    selectedTable = table;
    frameButton.disabled = true;
    frameMenu.hidden = true;
    renderResizeHandles();
  }

  editor.addEventListener("click", event => {
    if (suppressImageClick) {
      suppressImageClick = false;
      event.preventDefault();
      event.stopPropagation();
      return;
    }
    const frame = event.target.closest(".pw-image-frame");
    if (frame && editor.contains(frame)) {
      selectImage(frame);
      return;
    }
    const table = event.target.closest("table.pw-writer-table");
    if (table && editor.contains(table)) {
      selectTable(table);
      return;
    }
    clearResizeSelection();
  });

  window.addEventListener("resize", renderResizeHandles, { passive: true });
  window.addEventListener("scroll", renderResizeHandles, { passive: true, capture: true });
  window.addEventListener("pixelwriterpageschange", renderResizeHandles);

  function ensureColumnGroup(table) {
    let group = table.querySelector(":scope > colgroup");
    const count = table.rows[0] ? table.rows[0].cells.length : 0;
    if (!group) {
      group = document.createElement("colgroup");
      for (let index = 0; index < count; index++) {
        const col = document.createElement("col");
        col.style.width = (100 / count) + "%";
        group.append(col);
      }
      table.insertBefore(group, table.firstChild);
    }
    return Array.from(group.children);
  }

  function ensureColumnGroup(table) {
    let group = table.querySelector(":scope > colgroup");
    const count = table.rows[0] ? table.rows[0].cells.length : 0;
    if (!group) {
      group = document.createElement("colgroup");
      for (let index = 0; index < count; index++) {
        group.append(document.createElement("col"));
      }
      table.insertBefore(group, table.firstChild);
    }
    return Array.from(group.children);
  }

  function startResize(event) {
    const handle = event.target.closest(".pw-resize-handle");
    if (!handle) return;

    event.preventDefault();
    event.stopPropagation();
    if (!dispatchBefore("insertFromPaste")) return;

    const kind = handle.dataset.resizeKind;
    const index = Number(handle.dataset.resizeIndex || 0);
    const startX = event.clientX;
    const startY = event.clientY;
    const pointerId = event.pointerId;

    if (kind === "pw-image-resize" && selectedImage) {
      const image = selectedImage.querySelector("img");
      if (!image) return;

      const rect = image.getBoundingClientRect();
      const width = image.offsetWidth || rect.width;
      const height = image.offsetHeight || rect.height;
      const content = selectedImage.closest(".writer-page-content");
      const frameStyle = getComputedStyle(selectedImage);
      const horizontalPadding =
        (parseFloat(frameStyle.paddingLeft) || 0) +
        (parseFloat(frameStyle.paddingRight) || 0) +
        (parseFloat(frameStyle.borderLeftWidth) || 0) +
        (parseFloat(frameStyle.borderRightWidth) || 0);
      const scaleX = rect.width / Math.max(1, width);
      const scaleY = rect.height / Math.max(1, height);
      const maxWidth = Math.max(48,
        (content ? content.clientWidth : width) - horizontalPadding - 4);
      const direction = ["nw", "n", "ne", "e", "se", "s", "sw", "w"]
        .find(position => handle.classList.contains(position)) || "se";

      resizeDrag = {
        pointerId, kind, handle, image, startX, startY,
        startWidth: width,
        startHeight: height,
        scaleX, scaleY,
        maxWidth,
        maxHeight: 900,
        direction,
        changed: false
      };
    } else if (kind === "pw-table-col-resize" && selectedTable) {
      const cells = selectedTable.rows[0]
        ? Array.from(selectedTable.rows[0].cells)
        : [];
      const first = cells[index];
      const second = cells[index + 1];
      if (!first || !second) return;

      const tableRect = selectedTable.getBoundingClientRect();
      const tableWidth = selectedTable.offsetWidth || tableRect.width;
      const scaleX = tableRect.width / Math.max(1, tableWidth);
      const a = first.getBoundingClientRect();
      const b = second.getBoundingClientRect();
      const visualLeftIndex = a.left <= b.left ? index : index + 1;
      const visualRightIndex = visualLeftIndex === index ? index + 1 : index;
      const cols = ensureColumnGroup(selectedTable);
      if (cols.length !== cells.length) return;

      selectedTable.style.tableLayout = "fixed";
      selectedTable.style.width = "100%";
      const widths = cells.map(cell =>
        cell.getBoundingClientRect().width / Math.max(.01, scaleX)
      );
      cols.forEach((col, columnIndex) => {
        col.style.width = widths[columnIndex] + "px";
      });

      resizeDrag = {
        pointerId, kind, handle, startX, startY,
        cols, tableWidth, scaleX,
        leftIndex: visualLeftIndex,
        rightIndex: visualRightIndex,
        leftStart: widths[visualLeftIndex],
        rightStart: widths[visualRightIndex],
        changed: false
      };
    } else if (kind === "pw-table-row-resize" && selectedTable) {
      const rows = Array.from(selectedTable.rows);
      const first = rows[index];
      const second = rows[index + 1];
      if (!first || !second) return;

      const tableRect = selectedTable.getBoundingClientRect();
      const scaleY = tableRect.height / Math.max(1, selectedTable.offsetHeight || tableRect.height);
      resizeDrag = {
        pointerId, kind, handle, startX, startY,
        first, second, scaleY,
        firstStart: first.getBoundingClientRect().height / Math.max(.01, scaleY),
        secondStart: second.getBoundingClientRect().height / Math.max(.01, scaleY),
        changed: false
      };
    } else {
      return;
    }

    try { handle.setPointerCapture(pointerId); } catch {}
    document.addEventListener("pointermove", moveResize, { passive: false });
    document.addEventListener("pointerup", finishResize);
    document.addEventListener("pointercancel", finishResize);
  }

  function setRowHeight(row, height) {
    Array.from(row.cells).forEach(cell => {
      cell.style.height = height + "px";
      cell.style.minHeight = "28px";
    });
  }

  function moveResize(event) {
    const drag = resizeDrag;
    if (!drag || event.pointerId !== drag.pointerId) return;
    event.preventDefault();

    const dx = (event.clientX - drag.startX) / (drag.scaleX || 1);
    const dy = (event.clientY - drag.startY) / (drag.scaleY || 1);

    if (drag.kind === "pw-image-resize") {
      const direction = drag.direction;
      const horizontalSign = direction.includes("e") ? 1 : direction.includes("w") ? -1 : 0;
      const verticalSign = direction.includes("s") ? 1 : direction.includes("n") ? -1 : 0;
      if (!horizontalSign && !verticalSign) return;

      const nextWidth = horizontalSign
        ? drag.startWidth + dx * horizontalSign
        : drag.startWidth;
      const nextHeight = verticalSign
        ? drag.startHeight + dy * verticalSign
        : drag.startHeight;
      const width = Math.max(48, Math.min(drag.maxWidth, nextWidth));
      const height = Math.max(36, Math.min(drag.maxHeight, nextHeight));

      drag.image.style.maxWidth = "100%";
      drag.image.style.maxHeight = "none";
      drag.image.style.width = width + "px";
      drag.image.style.height = height + "px";
      drag.image.style.objectFit = "fill";
      drag.changed = true;
      if (window.pixelWriterPagination) window.pixelWriterPagination.paginate();
      return;
    }

    if (drag.kind === "pw-table-col-resize") {
      const leftWidth = drag.leftStart + dx;
      const rightWidth = drag.rightStart - dx;
      if (leftWidth < 42 || rightWidth < 42) return;

      drag.cols[drag.leftIndex].style.width =
        (leftWidth / drag.tableWidth * 100) + "%";
      drag.cols[drag.rightIndex].style.width =
        (rightWidth / drag.tableWidth * 100) + "%";
      drag.changed = true;
      if (window.pixelWriterPagination) window.pixelWriterPagination.paginate();
      return;
    }

    const firstHeight = drag.firstStart + dy;
    const secondHeight = drag.secondStart - dy;
    if (firstHeight < 28 || secondHeight < 28) return;

    setRowHeight(drag.first, firstHeight);
    setRowHeight(drag.second, secondHeight);
    drag.changed = true;
    if (window.pixelWriterPagination) window.pixelWriterPagination.paginate();
  }

  function finishResize(event) {
    const drag = resizeDrag;
    if (!drag || (event && event.pointerId !== undefined &&
        event.pointerId !== drag.pointerId)) return;
    document.removeEventListener("pointermove", moveResize);
    document.removeEventListener("pointerup", finishResize);
    document.removeEventListener("pointercancel", finishResize);
    resizeDrag = null;
    if (drag.changed) dispatchInput("insertFromPaste");
    renderResizeHandles();
  }

  resizeOverlay.addEventListener("pointerdown", startResize);

  function rangeAtPoint(x, y) {
    if (typeof document.caretPositionFromPoint === "function") {
      const point = document.caretPositionFromPoint(x, y);
      if (point) {
        const range = document.createRange();
        range.setStart(point.offsetNode, point.offset);
        range.collapse(true);
        return range;
      }
    }
    if (typeof document.caretRangeFromPoint === "function") {
      return document.caretRangeFromPoint(x, y);
    }
    return null;
  }

  function fallbackDropRange(x, y) {
    const contents = Array.from(editor.querySelectorAll(".writer-page-content"));
    if (!contents.length) return null;

    let content = contents[0];
    let bestDistance = Infinity;
    contents.forEach(item => {
      const rect = item.getBoundingClientRect();
      const distance = y < rect.top ? rect.top - y : y > rect.bottom ? y - rect.bottom : 0;
      if (distance < bestDistance) {
        bestDistance = distance;
        content = item;
      }
    });

    const range = document.createRange();
    const children = Array.from(content.childNodes).filter(node =>
      node.nodeType !== Node.COMMENT_NODE
    );
    for (const child of children) {
      try {
        const childRange = document.createRange();
        childRange.selectNode(child);
        const rect = childRange.getBoundingClientRect();
        if (rect.height && y < rect.top + rect.height / 2) {
          childRange.collapse(true);
          return childRange;
        }
      } catch {}
    }
    range.selectNodeContents(content);
    range.collapse(false);
    return range;
  }

  function getImageDropRange(x, y) {
    const hitTarget = document.elementFromPoint(x, y);
    if (!hitTarget || (hitTarget !== editor && !editor.contains(hitTarget))) return null;

    let range = rangeAtPoint(x, y);
    if (!range || !insideEditor(range.startContainer)) {
      range = fallbackDropRange(x, y);
    }
    if (!range || !insideEditor(range.startContainer)) return null;

    const node = range.startContainer;
    const element = node.nodeType === Node.ELEMENT_NODE ? node : node.parentElement;
    if (!element) return range;

    const currentFrame = element.closest(".pw-image-frame");
    if (currentFrame) {
      const rect = currentFrame.getBoundingClientRect();
      range.selectNode(currentFrame);
      range.collapse(x < rect.left + rect.width / 2);
      return range;
    }

    const foldHeading = element.closest(".pw-fold-title,.pw-fold-heading");
    if (foldHeading) {
      const section = foldHeading.closest(".pw-fold-section");
      if (section) {
        range.selectNode(section);
        range.collapse(false);
      }
    }
    return range;
  }

  function startImageMove(event) {
    const frame = event.target.closest(".pw-image-frame");
    if (!frame || !editor.contains(frame) || event.button !== 0 || resizeDrag) return;

    event.preventDefault();
    selectImage(frame);
    imageMoveDrag = {
      frame,
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      moved: false
    };
    try { event.target.setPointerCapture(event.pointerId); } catch {}
    document.addEventListener("pointermove", moveImagePointer, { passive: false });
    document.addEventListener("pointerup", finishImageMove);
    document.addEventListener("pointercancel", cancelImageMove);
  }

  function moveImagePointer(event) {
    const drag = imageMoveDrag;
    if (!drag || event.pointerId !== drag.pointerId) return;

    const dx = event.clientX - drag.startX;
    const dy = event.clientY - drag.startY;
    if (!drag.moved && Math.hypot(dx, dy) < 6) return;

    event.preventDefault();
    drag.moved = true;
    drag.frame.classList.add("is-dragging");
    drag.frame.style.transform = "translate(" + dx + "px," + dy + "px)";
    drag.frame.style.opacity = ".72";
  }

  function finishImageMove(event) {
    const drag = imageMoveDrag;
    if (!drag || (event.pointerId !== undefined && event.pointerId !== drag.pointerId)) return;

    document.removeEventListener("pointermove", moveImagePointer);
    document.removeEventListener("pointerup", finishImageMove);
    document.removeEventListener("pointercancel", cancelImageMove);
    imageMoveDrag = null;

    drag.frame.classList.remove("is-dragging");
    drag.frame.style.transform = "";
    drag.frame.style.opacity = "";

    if (!drag.moved) {
      selectImage(drag.frame);
      return;
    }

    suppressImageClick = true;
    requestAnimationFrame(() => { suppressImageClick = false; });
    const range = getImageDropRange(event.clientX, event.clientY);
    if (!range || !dispatchBefore("insertFromPaste")) {
      selectImage(drag.frame);
      return;
    }

    const marker = document.createComment("pixel-writer-image-drop");
    try {
      range.insertNode(marker);
      drag.frame.remove();

      const insertion = document.createRange();
      insertion.setStartBefore(marker);
      insertion.collapse(true);
      const safeInsertion = splitTextBlockAtCaret(insertion);
      safeInsertion.insertNode(drag.frame);
      marker.remove();

      const next = drag.frame.nextSibling;
      if (next && next.nodeType === Node.TEXT_NODE &&
          (next.nodeValue || "").startsWith("\n")) {
        setCaret(next, 1);
      } else {
        appendCaretLine(drag.frame);
      }

      dispatchInput("insertFromPaste");
      selectImage(drag.frame);
    } catch (error) {
      marker.remove();
      console.error("Pixel Writer: image move failed.", error);
    }
  }

  function cancelImageMove(event) {
    if (!imageMoveDrag) return;
    if (event && event.pointerId !== undefined &&
        event.pointerId !== imageMoveDrag.pointerId) return;

    const frame = imageMoveDrag.frame;
    document.removeEventListener("pointermove", moveImagePointer);
    document.removeEventListener("pointerup", finishImageMove);
    document.removeEventListener("pointercancel", cancelImageMove);
    imageMoveDrag = null;
    frame.classList.remove("is-dragging");
    frame.style.transform = "";
    frame.style.opacity = "";
    selectImage(frame);
  }

  editor.addEventListener("pointerdown", startImageMove);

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
      image.draggable = false;
      image.alt = file.name.replace(/\.[^.]+$/u, "") || "تصویر سند";
      image.loading = "lazy";
      image.addEventListener("load", () => {
        if (window.pixelWriterPagination) {
          window.pixelWriterPagination.paginate();
        }
        if (selectedImage === figure) renderResizeHandles();
      }, { once: true });
      image.src = src;
      figure.append(image);

      if (insertNodeAtSelection(figure)) {
        selectImage(figure);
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
      renderResizeHandles();
      frameMenu.hidden = true;
      frameButton.setAttribute("aria-expanded", "false");
    });
  });

  function createTable(rows, columns) {
    const table = document.createElement("table");
    table.className = "pw-writer-table";
    table.setAttribute("aria-label", "جدول سند");
    table.setAttribute("dir", "auto");

    const colgroup = document.createElement("colgroup");
    for (let index = 0; index < columns; index++) {
      const col = document.createElement("col");
      col.style.width = (100 / columns) + "%";
      colgroup.append(col);
    }
    table.append(colgroup);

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
    if (insertNodeAtSelection(table)) {
      tableDialog.close();
      selectTable(table);
    }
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

  const builtinFontFamilies = [
    "Estedad", "Lalezar", "Vazirmatn", "Shabnam", "Samim",
    "Sahel", "Gandom", "Tanha", "Parastoo", "IranNastaliq",
    "Inter", "Roboto", "Open Sans", "Lato", "Montserrat",
    "Poppins", "Merriweather", "Playfair Display", "Source Sans 3", "Roboto Mono"
  ];

  function refreshStyleFontOptions() {
    if (!styleFont) return;
    const previous = styleFont.value;
    const names = new Set(builtinFontFamilies);
    if (document.fonts && typeof document.fonts[Symbol.iterator] === "function") {
      for (const face of document.fonts) {
        const family = String(face.family || "").replace(/^["']|["']$/gu, "").trim();
        if (family && family.length < 80) names.add(family);
      }
    }
    styleFont.replaceChildren();
    const defaultOption = document.createElement("option");
    defaultOption.value = "";
    defaultOption.textContent = "فونت پیش‌فرض سند";
    styleFont.append(defaultOption);
    Array.from(names).sort((a, b) => a.localeCompare(b, "fa")).forEach(name => {
      const option = document.createElement("option");
      option.value = name;
      option.textContent = name;
      styleFont.append(option);
    });
    if (Array.from(styleFont.options).some(option => option.value === previous)) {
      styleFont.value = previous;
    }
  }

  refreshStyleFontOptions();
  styleFont.addEventListener("focus", refreshStyleFontOptions);
  styleDialog.addEventListener("click", refreshStyleFontOptions);
  if (document.fonts) {
    document.fonts.addEventListener?.("loadingdone", refreshStyleFontOptions);
  }

  styleForm.addEventListener("submit", event => {
    event.preventDefault();
    const name = document.getElementById("pwStyleName").value.trim();
    if (!name) {
      document.getElementById("pwStyleName").focus();
      return;
    }

    const fontSize = Math.min(48, Math.max(10,
      Number(document.getElementById("pwStyleSize").value) || 16));
    const fontFamily = styleFont.value.trim();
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
    if (fontFamily) css.fontFamily = '"' + fontFamily.replace(/"/gu, "") + '", sans-serif';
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
    if (!editable) clearResizeSelection();
  }

  new MutationObserver(syncControls).observe(editor, {
    attributes: true,
    attributeFilter: ["contenteditable"]
  });
  syncControls();
})();