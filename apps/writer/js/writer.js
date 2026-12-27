(() => {
  "use strict";

  const editor = document.getElementById("writingArea");
  const rtlButton = document.getElementById("rtlButton");
  const ltrButton = document.getElementById("ltrButton");
  const directionStatus = document.getElementById("directionStatus");

  function setDirection(direction) {
    const isRtl = direction === "rtl";
    editor.setAttribute("dir", direction);
    editor.style.textAlign = isRtl ? "right" : "left";
    rtlButton.classList.toggle("is-active", isRtl);
    ltrButton.classList.toggle("is-active", !isRtl);
    rtlButton.setAttribute("aria-pressed", String(isRtl));
    ltrButton.setAttribute("aria-pressed", String(!isRtl));
    directionStatus.textContent = isRtl
      ? "جهت نوشتار: راست‌به‌چپ"
      : "جهت نوشتار: چپ‌به‌راست";
    editor.focus();
  }

  rtlButton.addEventListener("click", () => setDirection("rtl"));
  ltrButton.addEventListener("click", () => setDirection("ltr"));

  editor.addEventListener("paste", (event) => {
    event.preventDefault();
    const text = (event.clipboardData || window.clipboardData).getData("text/plain");
    document.execCommand("insertText", false, text);
  });

  setDirection("rtl");
})();
