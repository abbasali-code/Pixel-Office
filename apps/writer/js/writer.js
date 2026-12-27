(() => {
  "use strict";

  const editor = document.getElementById("writingArea");
  const rtlButton = document.getElementById("rtlButton");
  const ltrButton = document.getElementById("ltrButton");
  const directionStatus = document.getElementById("directionStatus");
  const boldButton = document.getElementById("boldButton");
  const italicButton = document.getElementById("italicButton");
  const underlineButton = document.getElementById("underlineButton");
  const fontSizeSelect = document.getElementById("fontSizeSelect");
  const textColorInput = document.getElementById("textColorInput");
  const highlightColorInput = document.getElementById("highlightColorInput");
  let savedRange = null;

  function rememberSelection() {
    const selection = window.getSelection();
    if (!selection || !selection.rangeCount) return;

    const range = selection.getRangeAt(0);
    if (editor.contains(selection.anchorNode) && editor.contains(selection.focusNode)) {
      savedRange = range.cloneRange();
    }
  }

  function restoreSelection() {
    if (!savedRange || !editor.contains(savedRange.commonAncestorContainer)) {
      editor.focus();
      return false;
    }

    editor.focus();
    const selection = window.getSelection();
    selection.removeAllRanges();
    selection.addRange(savedRange.cloneRange());
    return true;
  }

  function applyInlineStyle(property, value, command) {
    restoreSelection();

    const selection = window.getSelection();
    if (!selection || !selection.rangeCount) return;

    const range = selection.getRangeAt(0).cloneRange();
    if (range.collapsed) {
      // Preserve the selected format for text typed at the current caret.
      document.execCommand(command, false, value);
      rememberSelection();
      return;
    }

    const walker = document.createTreeWalker(editor, NodeFilter.SHOW_TEXT);
    const textNodes = [];
    let node;

    while ((node = walker.nextNode())) {
      if (!node.nodeValue || !range.intersectsNode(node)) continue;

      const startOffset = range.startContainer === node ? range.startOffset : 0;
      const endOffset = range.endContainer === node ? range.endOffset : node.nodeValue.length;
      if (endOffset > startOffset) textNodes.push({ node, startOffset, endOffset });
    }

    const wrappers = [];
    // Process backwards so text splitting never changes offsets of remaining nodes.
    for (let i = textNodes.length - 1; i >= 0; i--) {
      const item = textNodes[i];
      let selectedNode = item.node;

      if (item.endOffset < selectedNode.nodeValue.length) {
        selectedNode.splitText(item.endOffset);
      }
      if (item.startOffset > 0) {
        selectedNode = selectedNode.splitText(item.startOffset);
      }

      const span = document.createElement("span");
      span.style.setProperty(property, value);
      selectedNode.parentNode.insertBefore(span, selectedNode);
      span.appendChild(selectedNode);
      wrappers.push(span);
    }

    if (!wrappers.length) return;

    wrappers.reverse();
    const updatedRange = document.createRange();
    updatedRange.setStartBefore(wrappers[0]);
    updatedRange.setEndAfter(wrappers[wrappers.length - 1]);

    selection.removeAllRanges();
    selection.addRange(updatedRange);
    savedRange = updatedRange.cloneRange();
    editor.focus();
  }

  function setDirection(direction) {
    const isRtl = direction === "rtl";
    editor.setAttribute("dir", direction);
    editor.style.textAlign = isRtl ? "right" : "left";
    rtlButton.classList.toggle("is-active", isRtl);
    ltrButton.classList.toggle("is-active", !isRtl);
    rtlButton.setAttribute("aria-pressed", String(isRtl));
    ltrButton.setAttribute("aria-pressed", String(!isRtl));
    directionStatus.textContent = isRtl ? "جهت نوشتار: راست‌به‌چپ" : "جهت نوشتار: چپ‌به‌راست";
    editor.focus();
  }

  function runFormat(command, button) {
    restoreSelection();
    document.execCommand(command, false, null);
    button.classList.toggle("is-active", document.queryCommandState(command));
    button.setAttribute("aria-pressed", String(document.queryCommandState(command)));
    rememberSelection();
  }

  [boldButton, italicButton, underlineButton].forEach((button) => {
    button.addEventListener("mousedown", (event) => event.preventDefault());
  });
  boldButton.addEventListener("click", () => runFormat("bold", boldButton));
  italicButton.addEventListener("click", () => runFormat("italic", italicButton));
  underlineButton.addEventListener("click", () => runFormat("underline", underlineButton));

  fontSizeSelect.addEventListener("mousedown", rememberSelection);

  [textColorInput, highlightColorInput].forEach((input) => {
    input.addEventListener("pointerdown", rememberSelection);
    input.addEventListener("mousedown", rememberSelection);
    input.addEventListener("keydown", (event) => {
      if (event.key === "Enter" || event.key === " ") rememberSelection();
    });
  });

  textColorInput.addEventListener("change", () => {
    applyInlineStyle("color", textColorInput.value, "foreColor");
  });

  highlightColorInput.addEventListener("change", () => {
    applyInlineStyle("background-color", highlightColorInput.value, "hiliteColor");
  });
  fontSizeSelect.addEventListener("change", () => {
    restoreSelection();
    document.execCommand("fontSize", false, "7");
    editor.querySelectorAll('font[size="7"]').forEach((node) => {
      const span = document.createElement("span");
      span.style.fontSize = fontSizeSelect.value + "px";
      while (node.firstChild) span.appendChild(node.firstChild);
      node.replaceWith(span);
    });
    rememberSelection();
  });

  editor.addEventListener("keyup", () => {
    rememberSelection();
    boldButton.classList.toggle("is-active", document.queryCommandState("bold"));
    italicButton.classList.toggle("is-active", document.queryCommandState("italic"));
    underlineButton.classList.toggle("is-active", document.queryCommandState("underline"));
  });
  document.addEventListener("selectionchange", rememberSelection);
  editor.addEventListener("mouseup", rememberSelection);
  editor.addEventListener("input", rememberSelection);

  rtlButton.addEventListener("click", () => setDirection("rtl"));
  ltrButton.addEventListener("click", () => setDirection("ltr"));

  editor.addEventListener("paste", (event) => {
    event.preventDefault();
    const text = (event.clipboardData || window.clipboardData).getData("text/plain");
    document.execCommand("insertText", false, text);
  });

  setDirection("rtl");
})();
