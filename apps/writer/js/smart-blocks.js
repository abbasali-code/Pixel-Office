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

  function dispatchBeforeInput() {
    return editor.dispatchEvent(new InputEvent("beforeinput", {
      bubbles: true,
      cancelable: true,
      inputType: INPUT_TYPE,
      data: null
    }));
  }

  function dispatchInput() {
    editor.dispatchEvent(new InputEvent("input", {
      bubbles: true,
      inputType: INPUT_TYPE,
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

    if (checked) row.classList.add("is-checked");
    row.append(toggle, label);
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
      placeCaretAfter(block);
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

  function removeBlock(button) {
    const block = button.closest(".pw-smart-block");
    const parent = block && block.parentNode;
    if (!block || !parent || !dispatchBeforeInput()) return;

    const index = Array.prototype.indexOf.call(parent.childNodes, block);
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
    else if (action === "remove") removeBlock(button);
  });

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