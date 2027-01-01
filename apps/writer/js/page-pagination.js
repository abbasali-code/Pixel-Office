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


  function compareBoundaryPoints(left, right) {
    const leftRange = document.createRange();
    const rightRange = document.createRange();
    leftRange.setStart(left.node, left.offset);
    leftRange.collapse(true);
    rightRange.setStart(right.node, right.offset);
    rightRange.collapse(true);
    return leftRange.compareBoundaryPoints(Range.START_TO_START, rightRange);
  }

  // Temporary comments preserve the exact caret/selection while text nodes
  // are split and moved between page containers.
  function captureSelectionMarkers() {
    const selection = window.getSelection();
    if (!selection || !selection.rangeCount) return null;

    const anchorNode = selection.anchorNode;
    const focusNode = selection.focusNode;
    if (!anchorNode || !focusNode ||
        (anchorNode !== editor && !editor.contains(anchorNode)) ||
        (focusNode !== editor && !editor.contains(focusNode))) return null;

    const collapsed = selection.isCollapsed;
    const endpoints = [{
      key: "anchor",
      node: anchorNode,
      offset: selection.anchorOffset
    }];

    if (!collapsed) {
      endpoints.push({
        key: "focus",
        node: focusNode,
        offset: selection.focusOffset
      });
    }

    endpoints.sort((left, right) => compareBoundaryPoints(right, left));

    const bookmark = {};
    try {
      endpoints.forEach(endpoint => {
        const range = document.createRange();
        range.setStart(endpoint.node, endpoint.offset);
        range.collapse(true);
        const marker = document.createComment("pixel-writer-selection");
        range.insertNode(marker);
        bookmark[endpoint.key] = marker;
      });

      if (collapsed) bookmark.focus = bookmark.anchor;
      return bookmark;
    } catch {
      Object.values(bookmark).forEach(marker => marker.remove());
      return null;
    }
  }

  function restoreSelectionMarkers(bookmark) {
    if (!bookmark) return;

    try {
      const uniqueMarkers = Array.from(new Set([bookmark.anchor, bookmark.focus]));
      if (uniqueMarkers.some(marker =>
        !marker || !marker.parentNode || !editor.contains(marker)
      )) {
        uniqueMarkers.forEach(marker => marker?.remove());
        return;
      }

      // Save neighboring real nodes before removing any marker. This avoids
      // offset drift when both ends of a selection share the same parent.
      const markerSet = new Set(uniqueMarkers);
      const positions = new Map();
      uniqueMarkers.forEach(marker => {
        const parent = marker.parentNode;
        let previous = marker.previousSibling;
        let next = marker.nextSibling;
        while (previous && markerSet.has(previous)) previous = previous.previousSibling;
        while (next && markerSet.has(next)) next = next.nextSibling;
        positions.set(marker, { parent, previous, next });
      });

      uniqueMarkers.forEach(marker => marker.remove());

      const boundaries = new Map();
      positions.forEach((position, marker) => {
        let offset = 0;
        if (position.next && position.next.parentNode === position.parent) {
          offset = Array.prototype.indexOf.call(position.parent.childNodes, position.next);
        } else if (position.previous && position.previous.parentNode === position.parent) {
          offset = Array.prototype.indexOf.call(position.parent.childNodes, position.previous) + 1;
        }
        boundaries.set(marker, { node: position.parent, offset });
      });

      const anchor = boundaries.get(bookmark.anchor);
      const focus = boundaries.get(bookmark.focus);
      if (!anchor || !focus) return;

      const selection = window.getSelection();
      if (!selection) return;
      selection.removeAllRanges();

      if (typeof selection.setBaseAndExtent === "function") {
        selection.setBaseAndExtent(
          anchor.node, anchor.offset,
          focus.node, focus.offset
        );
        return;
      }

      const comparison = compareBoundaryPoints(anchor, focus);
      const range = document.createRange();
      if (comparison <= 0) {
        range.setStart(anchor.node, anchor.offset);
        range.setEnd(focus.node, focus.offset);
      } else {
        range.setStart(focus.node, focus.offset);
        range.setEnd(anchor.node, anchor.offset);
      }
      selection.addRange(range);
    } catch {
      // A stale browser selection must never interrupt pagination.
      Object.values(bookmark).forEach(marker => marker?.remove());
    }
  }

  function hasSelectionMarker(content) {
    const walker = document.createTreeWalker(content, NodeFilter.SHOW_COMMENT);
    let node;
    while ((node = walker.nextNode())) {
      if (node.nodeValue === "pixel-writer-selection") return true;
    }
    return false;
  }

  function hasVisibleContent(node) {
    if (!node || node.nodeType === Node.COMMENT_NODE) return false;
    if (node.nodeType === Node.TEXT_NODE) {
      return Boolean((node.nodeValue || "").trim());
    }
    if (node.nodeType !== Node.ELEMENT_NODE) return false;
    const range = document.createRange();
    range.selectNode(node);
    return range.getBoundingClientRect().height > 0;
  }

  function findOversizedAtomicOverflow(content, point) {
    if (!point || point.node !== content) return null;

    const children = content.childNodes;
    let index = point.offset;
    while (index < children.length && children[index].nodeType === Node.COMMENT_NODE) {
      index++;
    }

    const candidate = children[index];
    if (!candidate || candidate.nodeType !== Node.ELEMENT_NODE) return null;
    if (candidate.classList.contains("pw-fold-section")) return null;

    const atomicSelector = "img,video,iframe,svg,canvas,table,.pw-smart-block,.pw-image-frame";
    if (!candidate.matches(atomicSelector) && !candidate.querySelector(atomicSelector)) {
      return null;
    }

    const range = document.createRange();
    range.selectNode(candidate);
    const availableHeight = content.getBoundingClientRect().height;
    if (range.getBoundingClientRect().height <= availableHeight + 2) return null;

    return { node: candidate, index };
  }

  function hasVisibleContentAfter(content, startIndex) {
    for (let index = startIndex; index < content.childNodes.length; index++) {
      if (hasVisibleContent(content.childNodes[index])) return true;
    }
    return false;
  }

  function findOverflowPoint(content) {
    const contentRect = content.getBoundingClientRect();
    // Range rectangles and getBoundingClientRect use the same zoomed CSS pixels.
    const bottom = contentRect.bottom + 1;
    const walker = document.createTreeWalker(content, NodeFilter.SHOW_TEXT);
    let node;

    while ((node = walker.nextNode())) {
      const value = node.nodeValue || "";
      if (!value.length) continue;
      if (node.parentElement && node.parentElement.closest(".pw-smart-block,.pw-fold-title,.pw-image-frame,table")) continue;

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
    if (content.querySelector("img,table,hr,video,iframe,svg,canvas,.pw-smart-block,.pw-fold-section,.pw-image-frame")) return false;
    if (hasSelectionMarker(content)) return false;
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

  function paginate(preserveSelection = true) {
    if (busy || restoring) return pages().length;
    busy = true;
    let selectionBookmark = null;

    try {
      if (!pages().length) restore();
      let list = pages();

      // Do not touch the live caret for routine edits. Selection markers are
      // only needed when content will actually move to another page.
      const hasOverflow = list.some(page => {
        const content = pageContent(page);
        return Boolean(content &&
          content.clientHeight >= 200 &&
          content.scrollHeight > content.clientHeight + 2);
      });
      if (preserveSelection && hasOverflow) {
        selectionBookmark = captureSelectionMarkers();
      }

      for (let index = 0; index < list.length && index < PAGE_LIMIT; index++) {
        const page = list[index];
        const content = pageContent(page);
        if (!content || content.clientHeight < 200) continue;

        let guard = 0;
        while (content.scrollHeight > content.clientHeight + 2 && guard++ < 80) {
          let point = findOverflowPoint(content);
          if (!point) break;

          const oversized = findOversizedAtomicOverflow(content, point);
          if (oversized) {
            const hasContentBefore = Array.from(content.childNodes)
              .slice(0, oversized.index)
              .some(hasVisibleContent);

            if (!hasContentBefore) {
              const afterIndex = oversized.index + 1;
              if (!hasVisibleContentAfter(content, afterIndex)) break;
              point = { node: content, offset: afterIndex };
            } else {
              point = { node: content, offset: oversized.index };
            }
          }

          const previousTextLength = (content.textContent || "").length;
          const previousChildCount = content.childNodes.length;
          if (!moveOverflowToNextPage(page, point)) break;

          if (content.scrollHeight > content.clientHeight + 2 &&
              (content.textContent || "").length === previousTextLength &&
              content.childNodes.length === previousChildCount) {
            break;
          }
          list = pages();
        }
      }

      trimEmptyAutomaticPagesAtEnd();
      updateNumbers();
      notifyPages();
      return pages().length;
    } finally {
      restoreSelectionMarkers(selectionBookmark);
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
    const selectionBookmark = captureSelectionMarkers();

    try {
      restore();
      mergeAutomaticPages();
      const count = paginate(false);
      lastLayoutSignature = readLayoutSignature();
      return count;
    } finally {
      restoreSelectionMarkers(selectionBookmark);
    }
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