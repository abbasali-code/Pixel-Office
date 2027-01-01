(() => {
  "use strict";

  const editor = document.getElementById("writingArea");
  const control = document.getElementById("smartBlockControl");
  const trigger = document.getElementById("smartBlockButton");
  const menu = document.getElementById("smartBlockMenu");
  if (!editor || !control || !trigger || !menu) return;

  const INPUT_TYPE = "insertFromPaste";
  let savedRange = null;

  const definitions = {
    note: {
      title: "نکته",
      icon: "💡",
      ariaLabel: "بلوک نکته",
      placeholder: "متن نکته را اینجا بنویس..."
    },
    warning: {
      title: "هشدار",
      icon: "⚠",
      ariaLabel: "بلوک هشدار",
      placeholder: "متن هشدار را اینجا بنویس..."
    },
    checklist: {
      title: "چک‌لیست",
      icon: "✓",
      ariaLabel: "بلوک چک‌لیست"
    },
    code: {
      title: "کد",
      icon: "</>",
      ariaLabel: "بلوک کد"
    }
  };

  function elementFromNode(node) {
    if (!node) return null;
    return node.nodeType === Node.ELEMENT_NODE ? node : node.parentElement;
  }

  function rememberInsertionRange() {
    const selection = window.getSelection();
    if (!selection || !selection.rangeCount) {
      savedRange = null;
      return;
    }

    const range = selection.getRangeAt(0);
    if (editor.contains(range.startContainer) && editor.contains(range.endContainer)) {
      savedRange = range.cloneRange();
    } else {
      savedRange = null;
    }
  }

  function dispatchBeforeInput(inputType = INPUT_TYPE) {
    return editor.dispatchEvent(new InputEvent("beforeinput", {
      bubbles: true,
      cancelable: true,
      inputType,
      data: null
    }));
  }

  function dispatchInput(inputType = INPUT_TYPE) {
    editor.dispatchEvent(new InputEvent("input", {
      bubbles: true,
      inputType,
      data: null
    }));
  }

  function getInsertionRange() {
    let range = null;

    if (savedRange &&
        editor.contains(savedRange.startContainer) &&
        editor.contains(savedRange.endContainer)) {
      range = savedRange.cloneRange();
    } else {
      const selection = window.getSelection();
      if (selection && selection.rangeCount) {
        const current = selection.getRangeAt(0);
        if (editor.contains(current.startContainer) && editor.contains(current.endContainer)) {
          range = current.cloneRange();
        }
      }
    }
    savedRange = null;

    if (range) {
      const endElement = elementFromNode(range.endContainer);
      const insideBlock = endElement && endElement.closest(".pw-smart-block");
      if (insideBlock) {
        range.selectNode(insideBlock);
        range.collapse(false);
      } else {
        range.collapse(false);
        const pageContent = endElement && endElement.closest(".writer-page-content");
        if (!pageContent) range = null;
      }
    }

    if (!range) {
      const pageContents = editor.querySelectorAll(
        ":scope > .writer-page > .writer-page-content"
      );
      const target = pageContents[pageContents.length - 1];
      if (!target) return null;

      range = document.createRange();
      range.selectNodeContents(target);
      range.collapse(false);
    }

    return range;
  }

  function makeElement(tagName, className, text) {
    const element = document.createElement(tagName);
    if (className) element.className = className;
    if (text !== undefined) element.textContent = text;
    return element;
  }

  function makeActionButton(action, label, symbol, className) {
    const button = makeElement("button", className || "pw-smart-block__action", symbol);
    button.type = "button";
    button.dataset.smartBlockAction = action;
    button.setAttribute("aria-label", label);
    button.title = label;
    return button;
  }

  function createHeader(type) {
    const definition = definitions[type];
    const header = makeElement("div", "pw-smart-block__header");
    const identity = makeElement("div", "pw-smart-block__identity");
    const icon = makeElement("span", "pw-smart-block__icon", definition.icon);
    icon.setAttribute("aria-hidden", "true");
    const title = makeElement("strong", "pw-smart-block__title", definition.title);
    identity.append(icon, title);

    const actions = makeElement("div", "pw-smart-block__actions");
    actions.append(
      makeActionButton(
        "move-up",
        "انتقال بلوک به بالا",
        "↑",
        "pw-smart-block__action pw-smart-block__move"
      ),
      makeActionButton(
        "move-down",
        "انتقال بلوک به پایین",
        "↓",
        "pw-smart-block__action pw-smart-block__move"
      )
    );
    if (type === "checklist") {
      actions.append(makeActionButton(
        "add-item",
        "افزودن مورد",
        "＋",
        "pw-smart-block__action pw-smart-block__add"
      ));
    }
    actions.append(makeActionButton(
      "remove",
      "حذف بلوک",
      "×",
      "pw-smart-block__action pw-smart-block__remove"
    ));

    header.append(identity, actions);
    return header;
  }

  function createChecklistItem(labelText = "مورد جدید", checked = false) {
    const row = makeElement("div", "pw-smart-check-item");
    row.setAttribute("contenteditable", "false");

    const toggle = makeElement("button", "pw-smart-check-toggle");
    toggle.type = "button";
    toggle.dataset.smartBlockAction = "toggle-item";
    toggle.setAttribute("aria-label", "تغییر وضعیت مورد");
    toggle.setAttribute("aria-pressed", String(Boolean(checked)));
    toggle.title = checked ? "علامت‌گذاری‌شده" : "علامت‌گذاری‌نشده";

    const label = makeElement("span", "pw-smart-check-label", labelText);
    label.setAttribute("contenteditable", "true");
    label.setAttribute("dir", "auto");
    label.setAttribute("spellcheck", "true");

    const remove = makeElement("button", "pw-smart-check-remove", "×");
    remove.type = "button";
    remove.dataset.smartBlockAction = "remove-item";
    remove.setAttribute("aria-label", "حذف این مورد");
    remove.title = "حذف این مورد";

    if (checked) row.classList.add("is-checked");
    row.append(toggle, label, remove);
    return row;
  }

  function createSmartBlock(type) {
    const definition = definitions[type];
    if (!definition) return null;

    const block = makeElement("div", "pw-smart-block pw-smart-block--" + type);
    block.dataset.smartBlock = type;
    block.setAttribute("contenteditable", "false");
    block.setAttribute("role", "group");
    block.setAttribute("aria-label", definition.ariaLabel);
    block.append(createHeader(type));

    if (type === "note" || type === "warning") {
      const body = makeElement("div", "pw-smart-block__body");
      body.setAttribute("contenteditable", "true");
      body.setAttribute("dir", "auto");
      body.setAttribute("spellcheck", "true");
      body.dataset.placeholder = definition.placeholder;
      block.append(body);
    } else if (type === "checklist") {
      const body = makeElement("div", "pw-smart-check-list");
      body.append(
        createChecklistItem("مورد اول"),
        createChecklistItem("مورد دوم"),
        createChecklistItem("مورد سوم")
      );
      block.append(body);
    } else if (type === "code") {
      const body = makeElement("pre", "pw-smart-block__body pw-smart-block__code");
      body.setAttribute("contenteditable", "true");
      body.setAttribute("spellcheck", "false");
      body.setAttribute("dir", "ltr");
      body.textContent = "// کد خود را اینجا بنویسید";
      block.append(body);
    }

    return block;
  }

  function placeCaretAfter(node) {
    editor.focus({ preventScroll: true });
    const selection = window.getSelection();
    if (!selection) return;

    const range = document.createRange();
    range.setStartAfter(node);
    range.collapse(true);
    selection.removeAllRanges();
    selection.addRange(range);
  }

  function placeCaretInText(node, offset = 0) {
    editor.focus({ preventScroll: true });
    const selection = window.getSelection();
    if (!selection) return;

    const range = document.createRange();
    range.setStart(node, Math.max(0, Math.min(offset, node.length)));
    range.collapse(true);
    selection.removeAllRanges();
    selection.addRange(range);
  }

  function placeCaretInside(node) {
    editor.focus({ preventScroll: true });
    const selection = window.getSelection();
    if (!selection) return;

    const range = document.createRange();
    range.selectNodeContents(node);
    range.collapse(false);
    selection.removeAllRanges();
    selection.addRange(range);
  }

  function closeMenu() {
    menu.hidden = true;
    trigger.setAttribute("aria-expanded", "false");
  }

  function insertBlock(type) {
    const block = createSmartBlock(type);
    if (!block || !dispatchBeforeInput()) return;

    const range = getInsertionRange();
    if (!range) return;

    try {
      range.insertNode(block);

      // Keep a genuine editable caret position after every non-editable block.
      const afterLine = document.createTextNode("\n");
      block.parentNode.insertBefore(afterLine, block.nextSibling);
      placeCaretInText(afterLine, 1);
      updateMoveButtonStates(block.parentNode);

      dispatchInput();
      closeMenu();
      savedRange = null;
    } catch (error) {
      console.error("Pixel Writer: smart block insertion failed.", error);
    }
  }

  function updateChecklistItem(button) {
    const row = button.closest(".pw-smart-check-item");
    if (!row || !editor.contains(row) || !dispatchBeforeInput()) return;

    const checked = button.getAttribute("aria-pressed") !== "true";
    button.setAttribute("aria-pressed", String(checked));
    button.title = checked ? "علامت‌گذاری‌شده" : "علامت‌گذاری‌نشده";
    row.classList.toggle("is-checked", checked);
    dispatchInput();
  }

  function addChecklistItem(button) {
    const block = button.closest('.pw-smart-block[data-smart-block="checklist"]');
    const list = block && block.querySelector(".pw-smart-check-list");
    if (!list || !dispatchBeforeInput()) return;

    const row = createChecklistItem();
    list.append(row);
    const label = row.querySelector(".pw-smart-check-label");
    placeCaretInside(label);
    dispatchInput();
  }

  function takeTrailingLine(block) {
    const candidate = block && block.nextSibling;
    if (!candidate || candidate.nodeType !== Node.TEXT_NODE) return null;

    const match = (candidate.nodeValue || "").match(/^\n+/u);
    if (!match) return null;

    const line = document.createTextNode(match[0]);
    if (match[0].length === candidate.length) candidate.remove();
    else candidate.deleteData(0, match[0].length);
    return line;
  }

  function getAfterBlockAnchor(block) {
    const candidate = block && block.nextSibling;
    if (!candidate || candidate.nodeType !== Node.TEXT_NODE) return candidate;
    const match = (candidate.nodeValue || "").match(/^\n+/u);
    if (!match) return candidate;
    if (match[0].length === candidate.length) return candidate.nextSibling;
    return candidate.splitText(match[0].length);
  }

  function getNextContentNode(block) {
    const candidate = block && block.nextSibling;
    if (!candidate || candidate.nodeType !== Node.TEXT_NODE) return candidate;
    const match = (candidate.nodeValue || "").match(/^\n+/u);
    if (!match) return candidate;
    return match[0].length < candidate.length ? candidate : candidate.nextSibling;
  }

  function hasMovablePreviousNode(block) {
    const previous = block && block.previousSibling;
    return Boolean(previous && previous.nodeType !== Node.COMMENT_NODE &&
      (previous.nodeType !== Node.TEXT_NODE || previous.nodeValue.length));
  }

  function hasMovableNextNode(block) {
    const next = getNextContentNode(block);
    return Boolean(next && next.nodeType !== Node.COMMENT_NODE &&
      (next.nodeType !== Node.TEXT_NODE || next.nodeValue.length));
  }

  function updateMoveButtonStates(parent) {
    if (!parent) return;
    Array.from(parent.children).filter(node =>
      node.classList.contains("pw-smart-block")
    ).forEach(block => {
      const up = block.querySelector('[data-smart-block-action="move-up"]');
      const down = block.querySelector('[data-smart-block-action="move-down"]');
      if (up) up.disabled = !hasMovablePreviousNode(block);
      if (down) down.disabled = !hasMovableNextNode(block);
    });
  }

  function moveBlockAcrossPreviousLine(block, parent, previous) {
    const trailingLine = takeTrailingLine(block) || document.createTextNode("\n");
    if (previous.nodeType === Node.TEXT_NODE) {
      const value = previous.nodeValue || "";
      let lastBreak = value.lastIndexOf("\n");
      if (lastBreak === value.length - 1) {
        lastBreak = value.lastIndexOf("\n", lastBreak - 1);
      }
      const splitIndex = lastBreak < 0 ? 0 : lastBreak + 1;
      const line = splitIndex > 0 ? previous.splitText(splitIndex) : previous;
      parent.insertBefore(block, line);
      parent.insertBefore(trailingLine, line);
    } else {
      parent.insertBefore(block, previous);
      parent.insertBefore(trailingLine, previous);
    }
  }

  function moveBlockAcrossNextLine(block, parent, next) {
    const trailingLine = takeTrailingLine(block) || document.createTextNode("\n");
    if (next.nodeType === Node.TEXT_NODE) {
      const value = next.nodeValue || "";
      let splitIndex = value.indexOf("\n");
      if (value.startsWith("\n")) splitIndex = value.indexOf("\n", 1);
      if (splitIndex < 0) splitIndex = value.length;
      if (splitIndex < value.length) next.splitText(splitIndex);
      parent.insertBefore(next, block);
    } else {
      parent.insertBefore(next, block);
    }

    parent.insertBefore(trailingLine, block);
    parent.insertBefore(document.createTextNode("\n"), block.nextSibling);
  }

  function moveBlock(button, direction) {
    const block = button.closest(".pw-smart-block");
    const parent = block && block.parentElement;
    if (!block || !parent) return;

    const blocks = Array.from(parent.children).filter(node =>
      node.classList.contains("pw-smart-block")
    );
    const index = blocks.indexOf(block);
    const peer = direction === "up" ? blocks[index - 1] : blocks[index + 1];
    const adjacent = direction === "up"
      ? block.previousSibling
      : getNextContentNode(block);
    if ((!peer && !adjacent) || !dispatchBeforeInput()) return;

    if (peer) {
      const trailingLine = takeTrailingLine(block);
      if (direction === "up") {
        parent.insertBefore(block, peer);
      } else {
        const anchor = getAfterBlockAnchor(peer);
        parent.insertBefore(block, anchor);
      }
      if (trailingLine) parent.insertBefore(trailingLine, block.nextSibling);
    } else if (direction === "up") {
      moveBlockAcrossPreviousLine(block, parent, adjacent);
    } else {
      moveBlockAcrossNextLine(block, parent, adjacent);
    }

    updateMoveButtonStates(parent);
    dispatchInput();
  }

  function removeChecklistItem(button) {
    const row = button.closest(".pw-smart-check-item");
    const list = row && row.parentElement;
    const block = row && row.closest(".pw-smart-block");
    if (!row || !list || !block || !dispatchBeforeInput()) return;

    const rows = Array.from(list.children);
    const index = rows.indexOf(row);
    const next = rows[index + 1];
    const previous = rows[index - 1];
    row.remove();
    dispatchInput();

    const nextLabel = next && next.querySelector(".pw-smart-check-label");
    const previousLabel = previous && previous.querySelector(".pw-smart-check-label");
    if (nextLabel || previousLabel) placeCaretInside(nextLabel || previousLabel);
    else {
      const addButton = block.querySelector('[data-smart-block-action="add-item"]');
      if (addButton) addButton.focus({ preventScroll: true });
    }
  }

  function removeBlock(button) {
    const block = button.closest(".pw-smart-block");
    const parent = block && block.parentNode;
    if (!block || !parent || !dispatchBeforeInput()) return;

    const index = Array.prototype.indexOf.call(parent.childNodes, block);
    takeTrailingLine(block);
    block.remove();

    editor.focus({ preventScroll: true });
    const selection = window.getSelection();
    if (selection) {
      const range = document.createRange();
      range.setStart(parent, Math.min(index, parent.childNodes.length));
      range.collapse(true);
      selection.removeAllRanges();
      selection.addRange(range);
    }
    updateMoveButtonStates(parent);
    dispatchInput();
  }

  trigger.addEventListener("pointerdown", event => {
    rememberInsertionRange();
    event.preventDefault();
  });

  trigger.addEventListener("click", () => {
    const opening = menu.hidden;
    menu.hidden = !opening;
    trigger.setAttribute("aria-expanded", String(opening));
    if (opening) rememberInsertionRange();
  });

  menu.querySelectorAll("[data-smart-block-type]").forEach(button => {
    button.addEventListener("pointerdown", event => event.preventDefault());
    button.addEventListener("click", () => {
      insertBlock(button.dataset.smartBlockType);
    });
  });

  editor.addEventListener("pointerdown", event => {
    if (event.target.closest("[data-smart-block-action]")) event.preventDefault();
  });

  editor.addEventListener("click", event => {
    const button = event.target.closest("[data-smart-block-action]");
    if (!button || !editor.contains(button)) return;

    event.preventDefault();
    event.stopPropagation();

    const action = button.dataset.smartBlockAction;
    if (action === "toggle-item") updateChecklistItem(button);
    else if (action === "add-item") addChecklistItem(button);
    else if (action === "remove-item") removeChecklistItem(button);
    else if (action === "move-up") moveBlock(button, "up");
    else if (action === "move-down") moveBlock(button, "down");
    else if (action === "remove") removeBlock(button);
  });


  function caretRangeFromPoint(x, y) {
    if (typeof document.caretRangeFromPoint === "function") {
      return document.caretRangeFromPoint(x, y);
    }
    if (typeof document.caretPositionFromPoint === "function") {
      const point = document.caretPositionFromPoint(x, y);
      if (!point) return null;
      const range = document.createRange();
      range.setStart(point.offsetNode, point.offset);
      range.collapse(true);
      return range;
    }
    return null;
  }

  function isNearExistingTextCaret(range, y, lineHeight, content) {
    if (!range || range.startContainer.nodeType !== Node.TEXT_NODE ||
        !content.contains(range.startContainer)) return false;

    const node = range.startContainer;
    const offset = range.startOffset;
    if (!node.length) return false;

    const probe = document.createRange();
    if (offset < node.length) {
      probe.setStart(node, offset);
      probe.setEnd(node, offset + 1);
    } else if (offset > 0) {
      probe.setStart(node, offset - 1);
      probe.setEnd(node, offset);
    } else {
      return false;
    }

    const rect = probe.getBoundingClientRect();
    if (!rect.height) return false;
    const centerY = rect.top + rect.height / 2;
    return Math.abs(centerY - y) <= lineHeight * 0.48;
  }

  function visualRect(node) {
    if (!node || node.nodeType === Node.COMMENT_NODE) return null;
    const range = document.createRange();
    try {
      if (node.nodeType === Node.TEXT_NODE) range.selectNodeContents(node);
      else range.selectNode(node);
      const rect = range.getBoundingClientRect();
      return rect.height ? rect : null;
    } catch {
      return null;
    }
  }

  function insertAtNearestLine(event, content) {
    const style = getComputedStyle(content);
    const lineHeight = parseFloat(style.lineHeight) ||
      (parseFloat(style.fontSize) || 14) * 2.15;
    const contentRect = content.getBoundingClientRect();
    const clickY = Math.min(
      Math.max(event.clientY, contentRect.top + 1),
      contentRect.bottom - 1
    );

    let previous = null;
    let previousRect = null;
    let next = null;

    Array.from(content.childNodes).forEach(node => {
      if (node.nodeType === Node.COMMENT_NODE || next) return;
      const rect = visualRect(node);
      if (!rect) return;

      if (rect.bottom <= clickY) {
        previous = node;
        previousRect = rect;
      } else if (rect.top >= clickY) {
        next = node;
      } else {
        previous = node;
        previousRect = rect;
      }
    });

    let baseY = previousRect
      ? previousRect.bottom
      : contentRect.top + (parseFloat(style.paddingTop) || 0);
    if (previous && previous.nodeType === Node.ELEMENT_NODE) {
      baseY += parseFloat(getComputedStyle(previous).marginBottom) || 0;
    }

    const rows = Math.max(0, Math.min(
      80,
      Math.round((clickY - baseY) / lineHeight)
    ));
    const gap = document.createTextNode("\n".repeat(rows + 1));
    content.insertBefore(gap, next || null);
    placeCaretInText(gap, rows);
  }

  function handleBlankSurfaceClick(event) {
    if (!editor.isContentEditable) return;
    const target = elementFromNode(event.target);
    if (!target || target.closest(".pw-smart-block") ||
        target.closest("[data-smart-block-action]")) return;

    const page = target.matches(".writer-page")
      ? target
      : target.closest(".writer-page");
    const content = target.matches(".writer-page-content")
      ? target
      : page && page.querySelector(".writer-page-content");
    if (!content || (target !== content && target !== page)) return;

    const style = getComputedStyle(content);
    const lineHeight = parseFloat(style.lineHeight) ||
      (parseFloat(style.fontSize) || 14) * 2.15;
    const nearest = caretRangeFromPoint(event.clientX, event.clientY);
    if (isNearExistingTextCaret(nearest, event.clientY, lineHeight, content)) return;

    if (!dispatchBeforeInput("insertParagraph")) return;
    event.preventDefault();
    insertAtNearestLine(event, content);
    dispatchInput("insertParagraph");
  }

  editor.addEventListener("click", handleBlankSurfaceClick);

  document.addEventListener("pointerdown", event => {
    if (!control.contains(event.target)) closeMenu();
  });

  document.addEventListener("keydown", event => {
    if (event.key === "Escape" && !menu.hidden) {
      closeMenu();
      trigger.focus();
    }
  });

  function syncAvailability() {
    trigger.disabled = editor.getAttribute("contenteditable") !== "true";
  }

  const availabilityObserver = new MutationObserver(syncAvailability);
  availabilityObserver.observe(editor, {
    attributes: true,
    attributeFilter: ["contenteditable"]
  });
  syncAvailability();
})();