(() => {
  "use strict";
  const editor = document.getElementById("writingArea");
  const paper = document.querySelector(".paper");
  if (!editor || !paper) return;
  const PAGE_LIMIT = 200;
  const numberFa = new Intl.NumberFormat("fa-IR");
  const CONTENT = ".writer-page-content";
  let busy = false;
  let restoring = false;

  function pages() {
    return Array.from(editor.children).filter(node =>
      node.nodeType === Node.ELEMENT_NODE && node.classList.contains("writer-page")
    );
  }
  function pageContent(page) { return page && page.querySelector(CONTENT); }
  function newContent() {
    const content = document.createElement("div");
    content.className = "writer-page-content";
    content.setAttribute("aria-label", "متن صفحه");
    return content;
  }
  function newPage(manual = false) {
    const page = document.createElement("section");
    page.className = "writer-page";
    page.setAttribute("role", "group");
    if (manual) page.dataset.manualBreak = "true";
    page.append(newContent());
    return page;
  }
  function updateNumbers() {
    pages().forEach((page,index) => {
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
    const loose = Array.from(editor.childNodes).filter(node => !pageSet.has(node));

    if (!current.length) {
      const first = newPage(false);
      editor.replaceChildren(first);
      pageContent(first).append(...loose);
      current = [first];
    } else if (loose.length) {
      pageContent(current[current.length - 1]).append(...loose);
    }

    current.forEach(page => {
      if (!pageContent(page)) page.append(newContent());
    });
    updateNumbers();
    restoring = false;
    notifyPages();
    return current.length;
  }
  function overflowPoint(content) {
    const bottom = content.getBoundingClientRect().top + content.clientHeight + 1;
    const walker = document.createTreeWalker(content, NodeFilter.SHOW_TEXT);
    let node;
    while ((node = walker.nextNode())) {
      const value = node.nodeValue || "";
      if (!value.length) continue;
      const full = document.createRange();
      full.selectNodeContents(node);
      const fullRect = full.getBoundingClientRect();
      if (!fullRect.height || fullRect.bottom <= bottom) continue;

      const charRange = document.createRange();
      for (let offset = 0; offset < value.length; offset++) {
        charRange.setStart(node, offset);
        charRange.setEnd(node, offset + 1);
        const rect = charRange.getBoundingClientRect();
        if (!rect.height || rect.bottom <= bottom) continue;
        let split = offset;
        while (split > 0 && !/\s/u.test(value[split - 1])) split--;
        if (split === 0 && offset > 0) split = offset;
        return { node, offset: split };
      }
    }

    const children = Array.from(content.childNodes);
    for (let index = 0; index < children.length; index++) {
      const range = document.createRange();
      range.selectNode(children[index]);
      const rect = range.getBoundingClientRect();
      if (rect.height && rect.bottom > bottom) return { node: content, offset: index };
    }
    return null;
  }
  function isEmpty(page) {
    const content = pageContent(page);
    if (!content) return true;
    if (content.querySelector("img,table,hr,video,iframe,svg")) return false;
    return !(content.textContent || "").replace(/\u00a0/gu, " ").trim();
  }
  function moveOverflow(page, point) {
    const content = pageContent(page);
    if (!content || !point || !content.contains(point.node)) return false;
    const range = document.createRange();
    try {
      range.setStart(point.node, point.offset);
      range.setEnd(content, content.childNodes.length);
    } catch { return false; }
    const fragment = range.extractContents();
    if (!fragment.childNodes.length) return false;

    let next = page.nextElementSibling;
    if (!next || !next.classList.contains("writer-page") || next.dataset.manualBreak === "true") {
      next = newPage(false);
      editor.insertBefore(next, page.nextElementSibling);
    }
    pageContent(next).insertBefore(fragment, pageContent(next).firstChild);
    return true;
  }
  function trimEmptyTail() {
    let list = pages();
    while (list.length > 1) {
      const last = list[list.length - 1];
      if (last.dataset.manualBreak === "true" || !isEmpty(last)) break;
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
      for (let i = 0; i < list.length && i < PAGE_LIMIT; i++) {
        const page = list[i];
        const content = pageContent(page);
        if (!content || content.clientHeight < 200) continue;
        let guard = 0;
        while (content.scrollHeight > content.clientHeight + 1 && guard++ < 80) {
          const point = overflowPoint(content);
          if (!point || !moveOverflow(page, point)) break;
          list = pages();
        }
      }
      trimEmptyTail();
      updateNumbers();
      notifyPages();
      return pages().length;
    } finally {
      busy = false;
    }
  }
  function selectionContext() {
    const selection = window.getSelection();
    if (!selection || !selection.rangeCount) return null;
    const range = selection.getRangeAt(0);
    if (!editor.contains(range.startContainer) || !editor.contains(range.endContainer)) return null;
    const anchor = range.startContainer.nodeType === Node.ELEMENT_NODE
      ? range.startContainer
      : range.startContainer.parentElement;
    const content = anchor && anchor.closest(CONTENT);
    return content ? { range: range.cloneRange(), content } : null;
  }
  function insertPageBreak() {
    if (!editor.isContentEditable) return false;
    restore();
    const context = selectionContext();
    let content;
    let currentPage;
    let range;
    if (context) {
      content = context.content;
      currentPage = content.closest(".writer-page");
      range = context.range;
    } else {
      const all = pages();
      currentPage = all[all.length - 1];
      content = pageContent(currentPage);
      range = document.createRange();
      range.selectNodeContents(content);
      range.collapse(false);
    }
    if (!content || !currentPage) return false;

    editor.dispatchEvent(new InputEvent("beforeinput", {
      bubbles: true, cancelable: true, inputType: "insertParagraph"
    }));
    range.deleteContents();
    range.collapse(true);

    const tailRange = document.createRange();
    try {
      tailRange.setStart(range.startContainer, range.startOffset);
      tailRange.setEnd(content, content.childNodes.length);
    } catch { return false; }

    const tail = tailRange.extractContents();
    const next = newPage(true);
    editor.insertBefore(next, currentPage.nextElementSibling);
    const nextContent = pageContent(next);
    nextContent.append(tail);

    const caret = document.createRange();
    caret.selectNodeContents(nextContent);
    caret.collapse(true);
    const selection = window.getSelection();
    if (selection) {
      selection.removeAllRanges();
      selection.addRange(caret);
    }
    updateNumbers();
    notifyPages();
    editor.dispatchEvent(new InputEvent("input", {
      bubbles: true, inputType: "insertParagraph"
    }));
    editor.focus();
    return true;
  }

  window.pixelWriterPagination = {
    restore,
    paginate,
    insertPageBreak,
    getPageCount: () => pages().length
  };
  restore();
  window.addEventListener("resize", () => requestAnimationFrame(paginate), { passive: true });
  if ("ResizeObserver" in window) {
    const layoutObserver = new ResizeObserver(() => requestAnimationFrame(paginate));
    layoutObserver.observe(paper);
  }
  if (document.fonts) {
    document.fonts.addEventListener?.("loadingdone", () => requestAnimationFrame(paginate));
  }
})();