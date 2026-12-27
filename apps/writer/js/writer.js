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
    if (selection && selection.rangeCount && editor.contains(selection.anchorNode)) {
      savedRange = selection.getRangeAt(0).cloneRange();
    }
  }

  function restoreSelection() {
    editor.focus();
    if (!savedRange) return;
    const selection = window.getSelection();
    selection.removeAllRanges();
    selection.addRange(savedRange);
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
    input.addEventListener("keydown", (event) => {
      if (event.key === "Enter" || event.key === " ") rememberSelection();
    });
  });

  textColorInput.addEventListener("change", () => {
    restoreSelection();
    document.execCommand("foreColor", false, textColorInput.value);
    rememberSelection();
  });

  highlightColorInput.addEventListener("change", () => {
    restoreSelection();
    const command = document.queryCommandSupported("hiliteColor") ? "hiliteColor" : "backColor";
    document.execCommand(command, false, highlightColorInput.value);
    rememberSelection();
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