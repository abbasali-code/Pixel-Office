(() => {
  "use strict";

  const editor = document.getElementById("writingArea");
  const paper = document.querySelector(".paper");
  const output = {
    words: document.getElementById("statWords"),
    charsWithSpaces: document.getElementById("statCharsWithSpaces"),
    charsWithoutSpaces: document.getElementById("statCharsWithoutSpaces"),
    paragraphs: document.getElementById("statParagraphs"),
    pages: document.getElementById("statPages")
  };

  if (!editor || !paper || Object.values(output).some(element => !element)) return;

  const numberFormat = new Intl.NumberFormat("fa-IR");
  const blockTags = new Set([
    "ADDRESS", "ARTICLE", "BLOCKQUOTE", "DIV", "DL", "DT", "DD",
    "H1", "H2", "H3", "H4", "H5", "H6", "LI", "OL", "P", "PRE",
    "TABLE", "THEAD", "TBODY", "TFOOT", "TR", "TD", "TH", "UL"
  ]);

  function isBlock(element) {
    return element && element.nodeType === Node.ELEMENT_NODE &&
      blockTags.has(element.tagName);
  }

  function hasVisibleText(node) {
    return Boolean((node.textContent || "").replace(/\u00a0/gu, " ").trim());
  }

  function hasDirectInlineContent(element) {
    return Array.from(element.childNodes).some(child => {
      if (child.nodeType === Node.TEXT_NODE) {
        return Boolean((child.nodeValue || "").trim());
      }
      return child.nodeType === Node.ELEMENT_NODE &&
        !isBlock(child) && hasVisibleText(child);
    });
  }

  function countParagraphs() {
    let count = 0;
    let hasRootInlineContent = false;

    function countBlock(element) {
      const nestedBlocks = Array.from(element.children).filter(isBlock);
      if (!nestedBlocks.length) {
        count += 1;
        return;
      }

      if (hasDirectInlineContent(element)) count += 1;
      nestedBlocks.forEach(countBlock);
    }

    Array.from(editor.childNodes).forEach(child => {
      if (isBlock(child)) {
        if (hasRootInlineContent) {
          count += 1;
          hasRootInlineContent = false;
        }
        countBlock(child);
        return;
      }

      if (child.nodeType === Node.TEXT_NODE) {
        if ((child.nodeValue || "").trim()) hasRootInlineContent = true;
        return;
      }

      if (child.nodeType === Node.ELEMENT_NODE && hasVisibleText(child)) {
        hasRootInlineContent = true;
      }
    });

    if (hasRootInlineContent) count += 1;
    return count;
  }

  function getPageEstimate() {
    const editorStyle = window.getComputedStyle(editor);
    let baseHeight = Number.parseFloat(editorStyle.minHeight);
    if (!Number.isFinite(baseHeight) || baseHeight <= 0) {
      const viewportHeight = window.visualViewport?.height || window.innerHeight || 900;
      const compactLayout = window.matchMedia("(max-width: 900px), (pointer: coarse)").matches;
      baseHeight = compactLayout
        ? viewportHeight * 0.58
        : (window.matchMedia("(min-width: 1200px)").matches ? 950 : 880);
    }

    const zoom = Number.parseFloat(window.getComputedStyle(paper).zoom) || 1;
    const renderedHeight = editor.getBoundingClientRect().height / zoom;
    const contentHeight = Math.max(renderedHeight, editor.scrollHeight);
    return Math.max(1, Math.ceil(contentHeight / baseHeight - 0.001));
  }

  function getEditorText() {
    const chunks = [];

    function appendLineBreak() {
      if (chunks.length && chunks[chunks.length - 1] !== "\n") chunks.push("\n");
    }

    function visit(node) {
      if (node.nodeType === Node.TEXT_NODE) {
        chunks.push(node.nodeValue || "");
        return;
      }
      if (node.nodeType !== Node.ELEMENT_NODE) return;
      if (node.tagName === "BR") {
        appendLineBreak();
        return;
      }

      const isBlockElement = blockTags.has(node.tagName);
      if (isBlockElement) appendLineBreak();
      Array.from(node.childNodes).forEach(visit);
      if (isBlockElement) appendLineBreak();
    }

    Array.from(editor.childNodes).forEach(visit);
    return chunks.join("").replace(/^\n+|\n+$/gu, "");
  }

  function updateStatistics() {
    const visibleText = getEditorText();
    const normalizedText = visibleText
      .replace(/\r\n?/gu, "\n")
      .replace(/\n+/gu, " ")
      .replace(/\u00a0/gu, " ");

    const trimmedText = normalizedText.trim();
    const words = trimmedText ? (trimmedText.match(/\S+/gu) || []).length : 0;
    const charsWithSpaces = Array.from(normalizedText).length;
    const charsWithoutSpaces = Array.from(normalizedText.replace(/\s/gu, "")).length;

    output.words.textContent = numberFormat.format(words);
    output.charsWithSpaces.textContent = numberFormat.format(charsWithSpaces);
    output.charsWithoutSpaces.textContent = numberFormat.format(charsWithoutSpaces);
    output.paragraphs.textContent = numberFormat.format(countParagraphs());
    output.pages.textContent = numberFormat.format(getPageEstimate());
  }

  let updateFrame = 0;
  function scheduleUpdate() {
    if (updateFrame) return;
    updateFrame = window.requestAnimationFrame(() => {
      updateFrame = 0;
      updateStatistics();
    });
  }

  editor.addEventListener("input", scheduleUpdate);
  editor.addEventListener("keyup", scheduleUpdate);

  const contentObserver = new MutationObserver(scheduleUpdate);
  contentObserver.observe(editor, {
    subtree: true,
    childList: true,
    characterData: true,
    attributes: true
  });

  if ("ResizeObserver" in window) {
    const sizeObserver = new ResizeObserver(scheduleUpdate);
    sizeObserver.observe(editor);
  }

  window.addEventListener("resize", scheduleUpdate, { passive: true });
  if (document.fonts && document.fonts.ready) {
    document.fonts.ready.then(scheduleUpdate).catch(() => {});
  }

  updateStatistics();
})();