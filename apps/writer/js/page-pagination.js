(() => {
  "use strict";

  const editor = document.getElementById("writingArea");
  const paper = document.querySelector(".paper");
  const stage = document.querySelector(".paper-stage");
  if (!editor || !paper) return;

  const PAGE_LIMIT = 200;
  const CONTENT = ".writer-page-content";
  const numberFa = new Intl.NumberFormat("fa-IR");
  let busy = false;
  let restoring = false;
  let layoutFrame = 0;
  let lastLayoutSignature = "";

  function pages() {
    return Array.from(editor.children).filter(node =>
      node.nodeType === Node.ELEMENT_NODE &&
      node.classList.contains("writer-page")
    );
  }

  function pageContent(page) {
    return page && page.querySelector(CONTENT);
  }

  function createPageContent() {
    const content = document.createElement("div");
    content.className = "writer-page-content";
    content.setAttribute("aria-label", "متن صفحه");
    return content;
  }

  function createPage(manual = false) {
    const page = document.createElement("section");
    page.className = "writer-page";
    page.setAttribute("role", "group");
    if (manual) page.dataset.manualBreak = "true";
    page.append(createPageContent());
    return page;
  }

  function updateNumbers() {
    pages().forEach((page, index) => {
      const value = numberFa.format(index + 1);
      page.dataset.pageNumber = value;
      page.setAttribute("aria-label", "صفحه " + value);
    });
  }

  function notifyPages() {
    window.dispatchEvent(new CustomEvent("pixelwriterpageschange", {
      detail: { count: pages().length }
    }));
  }

  function restore() {
    if (restoring) return pages().length;
    restoring = true;

    let current = pages();
    const pageSet = new Set(current);
    const looseNodes = Array.from(editor.childNodes).filter(node => !pageSet.has(node));

    if (!current.length) {
      const firstPage = createPage(false);
      editor.replaceChildren(firstPage);
      pageContent(firstPage).append(...looseNodes);
      current = [firstPage];
    } else if (looseNodes.length) {
      pageContent(current[current.length - 1]).append(...looseNodes);
    }

    current.forEach(page => {
      if (!pageContent(page)) page.append(createPageContent());
    });

    updateNumbers();
    restoring = false;
    notifyPages();
    return current.length;
  }

  // Auto-created pages are layout fragments, not permanent document breaks.
  // Merge them before recalculating so a narrower viewport can never permanently
  // fragment a document that later returns to a wider desktop layout.
  function mergeAutomaticPages() {
    const list = pages();
    let merged = false;

    for (let index = 1; index < list.length; index++) {
      const page = list[index];
      if (page.dataset.manualBreak === "true") continue;

      const previousPage = list[index - 1];
      const source = pageContent(page);
      const destination = pageContent(previousPage);
      if (!source || !destination) continue;

      while (source.firstChild) {
        destination.append(source.firstChild);
      }

      page.remove();
      list.splice(index, 1);
      index--;
      merged = true;
    }

    if (merged) {
      updateNumbers();
      notifyPages();
    }
    return merged;
  }

  function findOverflowPoint(content) {
    const contentRect = content.getBoundingClientRect();
    const bottom = contentRect.top + content.clientHeight + 1;
    const walker = document.createTreeWalker(content, NodeFilter.SHOW_TEXT);
    let node;

    while ((node = walker.nextNode())) {
      const value = node.nodeValue || "";
      if (!value.length) continue;

      const fullRange = document.createRange();
      fullRange.selectNodeContents(node);
      const fullRect = fullRange.getBoundingClientRect();
      if (!fullRect.height || fullRect.bottom <= bottom) continue;

      const charRange = document.createRange();
      for (let offset = 0; offset < value.length; offset++) {
        charRange.setStart(node, offset);
        charRange.setEnd(node, offset + 1);
        const rect = charRange.getBoundingClientRect();
        if (!rect.height || rect.bottom <= bottom) continue;

        let splitOffset = offset;
        while (splitOffset > 0 && !/\s/u.test(value[splitOffset - 1])) {
          splitOffset--;
        }
        if (splitOffset === 0 && offset > 0) splitOffset = offset;
        return { node, offset: splitOffset };
      }
    }

    // Fallback for non-text content such as an image or an empty block.
    const children = Array.from(content.childNodes);
    for (let index = 0; index < children.length; index++) {
      const range = document.createRange();
      range.selectNode(children[index]);
      const rect = range.getBoundingClientRect();
      if (rect.height && rect.bottom > bottom) {
        return { node: content, offset: index };
      }
    }
    return null;
  }

  function isPageEmpty(page) {
    const content = pageContent(page);
    if (!content) return true;
    if (content.querySelector("img,table,hr,video,iframe,svg,canvas")) return false;
    return !(content.textContent || "").replace(/\u00a0/gu, " ").trim();
  }

  function moveOverflowToNextPage(page, point) {
    const content = pageContent(page);
    if (!content || !point || !content.contains(point.node)) return false;

    const range = document.createRange();
    try {
      range.setStart(point.node, point.offset);
      range.setEnd(content, content.childNodes.length);
    } catch {
      return false;
    }

    const fragment = range.extractContents();
    if (!fragment.childNodes.length) return false;

    let nextPage = page.nextElementSibling;
    if (!nextPage ||
        !nextPage.classList.contains("writer-page") ||
        nextPage.dataset.manualBreak === "true") {
      nextPage = createPage(false);
      editor.insertBefore(nextPage, page.nextElementSibling);
    }

    pageContent(nextPage).insertBefore(fragment, pageContent(nextPage).firstChild);
    return true;
  }

  function trimEmptyAutomaticPagesAtEnd() {
    let list = pages();
    while (list.length > 1) {
      const last = list[list.length - 1];
      if (last.dataset.manualBreak === "true" || !isPageEmpty(last)) break;
      last.remove();
      list = pages();
    }
  }

  function paginate() {
    if (busy || restoring) return pages().length;
    busy = true;

    try {
      if (!pages().length) restore();
      let list = pages();

      for (let index = 0; index < list.length && index < PAGE_LIMIT; index++) {
        const page = list[index];
        const content = pageContent(page);
        if (!content || content.clientHeight < 200) continue;

        let guard = 0;
        while (content.scrollHeight > content.clientHeight + 2 && guard++ < 80) {
          const point = findOverflowPoint(content);
          if (!point || !moveOverflowToNextPage(page, point)) break;
          list = pages();
        }
      }

      trimEmptyAutomaticPagesAtEnd();
      updateNumbers();
      notifyPages();
      return pages().length;
    } finally {
      busy = false;
    }
  }

  function readLayoutSignature() {
    const firstPage = pages()[0];
    const content = pageContent(firstPage);
    if (!firstPage || !content) return "";

    const pageStyle = window.getComputedStyle(firstPage);
    const contentStyle = window.getComputedStyle(content);
    const pageRect = firstPage.getBoundingClientRect();
    const contentRect = content.getBoundingClientRect();
    const stageWidth = stage ? stage.clientWidth : 0;

    return [
      Math.round(stageWidth),
      Math.round(pageRect.width),
      Math.round(pageRect.height),
      Math.round(contentRect.width),
      Math.round(contentRect.height),
      contentStyle.fontSize,
      contentStyle.lineHeight,
      pageStyle.paddingTop,
      pageStyle.paddingRight,
      pageStyle.paddingBottom,
      pageStyle.paddingLeft,
      window.matchMedia("(max-width: 680px)").matches,
      window.matchMedia("(hover: none)").matches,
      window.matchMedia("(pointer: coarse)").matches
    ].join("|");
  }

  // Full reflow is used only when the available layout changes or a document
  // is restored. Normal typing uses paginate() and does not undo manual breaks.
  function reflow() {
    if (busy || restoring) return pages().length;
    restore();
    mergeAutomaticPages();
    const count = paginate();
    lastLayoutSignature = readLayoutSignature();
    return count;
  }

  function scheduleResponsiveReflow() {
    if (layoutFrame) return;

    layoutFrame = requestAnimationFrame(() => {
      layoutFrame = requestAnimationFrame(() => {
        layoutFrame = 0;
        const signature = readLayoutSignature();
        if (!signature || signature === lastLayoutSignature) return;

        lastLayoutSignature = signature;
        reflow();
        lastLayoutSignature = readLayoutSignature();
      });
    });
  }

  function getSelectionContext() {
    const selection = window.getSelection();
    if (!selection || !selection.rangeCount) return null;

    const range = selection.getRangeAt(0);
    if (!editor.contains(range.startContainer) ||
        !editor.contains(range.endContainer)) return null;

    const anchor = range.startContainer.nodeType === Node.ELEMENT_NODE
      ? range.startContainer
      : range.startContainer.parentElement;
    const content = anchor && anchor.closest(CONTENT);
    return content ? { range: range.cloneRange(), content } : null;
  }

  function insertPageBreak() {
    if (!editor.isContentEditable) return false;
    restore();

    const context = getSelectionContext();
    let content;
    let currentPage;
    let range;

    if (context) {
      content = context.content;
      currentPage = content.closest(".writer-page");
      range = context.range;
    } else {
      const list = pages();
      currentPage = list[list.length - 1];
      content = pageContent(currentPage);
      range = document.createRange();
      range.selectNodeContents(content);
      range.collapse(false);
    }

    if (!content || !currentPage) return false;

    editor.dispatchEvent(new InputEvent("beforeinput", {
      bubbles: true,
      cancelable: true,
      inputType: "insertParagraph"
    }));

    range.deleteContents();
    range.collapse(true);

    const tailRange = document.createRange();
    try {
      tailRange.setStart(range.startContainer, range.startOffset);
      tailRange.setEnd(content, content.childNodes.length);
    } catch {
      return false;
    }

    const tail = tailRange.extractContents();
    const nextPage = createPage(true);
    editor.insertBefore(nextPage, currentPage.nextElementSibling);
    pageContent(nextPage).append(tail);

    const caret = document.createRange();
    caret.selectNodeContents(pageContent(nextPage));
    caret.collapse(true);
    const selection = window.getSelection();
    if (selection) {
      selection.removeAllRanges();
      selection.addRange(caret);
    }

    updateNumbers();
    notifyPages();
    editor.dispatchEvent(new InputEvent("input", {
      bubbles: true,
      inputType: "insertParagraph"
    }));
    editor.focus();
    return true;
  }

  window.pixelWriterPagination = {
    restore,
    paginate,
    reflow,
    insertPageBreak,
    getPageCount: () => pages().length
  };

  restore();
  lastLayoutSignature = readLayoutSignature();
  requestAnimationFrame(() => reflow());

  window.addEventListener("resize", scheduleResponsiveReflow, { passive: true });
  window.addEventListener("orientationchange", scheduleResponsiveReflow, { passive: true });
  if (window.visualViewport) {
    window.visualViewport.addEventListener("resize", scheduleResponsiveReflow, { passive: true });
  }

  if ("ResizeObserver" in window) {
    const layoutObserver = new ResizeObserver(scheduleResponsiveReflow);
    if (stage) layoutObserver.observe(stage);
    const firstContent = pageContent(pages()[0]);
    if (firstContent) layoutObserver.observe(firstContent);
  }

  for (const query of [
    "(max-width: 680px)",
    "(hover: none)",
    "(pointer: coarse)"
  ]) {
    const media = window.matchMedia(query);
    if (media.addEventListener) media.addEventListener("change", scheduleResponsiveReflow);
    else if (media.addListener) media.addListener(scheduleResponsiveReflow);
  }

  if (document.fonts) {
    document.fonts.addEventListener?.("loadingdone", scheduleResponsiveReflow);
  }
})();