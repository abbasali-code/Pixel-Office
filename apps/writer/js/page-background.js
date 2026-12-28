(() => {
  "use strict";
  const paper = document.querySelector(".paper");
  const layer = document.getElementById("pageBackgroundLayer");
  const image = document.getElementById("pageBackgroundImage");
  const control = document.getElementById("pageBackgroundControl");
  if (!paper || !layer || !image || !control) return;

  const button = document.getElementById("pageBackgroundButton");
  const popover = document.getElementById("pageBackgroundPopover");
  const closeButton = document.getElementById("pageBgClose");
  const templates = document.getElementById("pageBgTemplates");
  const colorInput = document.getElementById("pageBgColor");
  const colorValue = document.getElementById("pageBgColorValue");
  const imageInput = document.getElementById("pageBgImageInput");
  const imageTools = document.getElementById("pageBgImageTools");
  const status = document.getElementById("pageBgStatus");
  const resetImage = document.getElementById("pageBgResetImage");
  const removeImage = document.getElementById("pageBgRemoveImage");
  const controls = {
    width: document.getElementById("pageBgWidth"),
    height: document.getElementById("pageBgHeight"),
    x: document.getElementById("pageBgX"),
    y: document.getElementById("pageBgY"),
    opacity: document.getElementById("pageBgOpacity")
  };
  const outputs = {
    width: document.getElementById("pageBgWidthValue"),
    height: document.getElementById("pageBgHeightValue"),
    x: document.getElementById("pageBgXValue"),
    y: document.getElementById("pageBgYValue"),
    opacity: document.getElementById("pageBgOpacityValue")
  };
  const numberFa = new Intl.NumberFormat("fa-IR");
  const presets = {
    plain: { name: "سفید", background: "#ffffff" },
    cream: { name: "کاغذ کرم", background: "#fff5df" },
    blue: { name: "آبی ملایم", background: "#eaf3ff" },
    pink: { name: "صورتی", background: "#fff0f3" },
    green: { name: "سبز روشن", background: "#eff7ed" },
    grid: { name: "شبکه‌ای", background: "linear-gradient(#dce3e8 1px, transparent 1px), linear-gradient(90deg, #dce3e8 1px, transparent 1px), #fff", size: "24px 24px" },
    dots: { name: "نقطه‌ای", background: "radial-gradient(#c9cdd2 1px, transparent 1px), #fff", size: "18px 18px" },
    lined: { name: "خط‌دار", background: "repeating-linear-gradient(to bottom, #fff 0, #fff 31px, #dce5ef 32px)" }
  };
  let state = { type: "template", template: "plain", color: "#ffffff", image: null, width: 500, height: 500, x: 147, y: 120, opacity: 100 };
  let objectUrl = null;

  function updateStatus(message, error = false) {
    status.textContent = message;
    status.dataset.state = error ? "error" : "normal";
  }
  function updateOutputs() {
    for (const key of Object.keys(controls)) {
      outputs[key].textContent = key === "opacity"
        ? numberFa.format(Number(controls[key].value)) + "٪"
        : numberFa.format(Number(controls[key].value)) + " px";
    }
  }
  function syncControls() {
    for (const key of Object.keys(controls)) controls[key].value = String(state[key]);
    updateOutputs();
    imageTools.hidden = !state.image;
    colorInput.value = state.color || "#ffffff";
    colorValue.textContent = (state.color || "#ffffff").toUpperCase();
    templates.querySelectorAll("[data-bg-template]").forEach(item => {
      item.classList.toggle("is-active", state.type === "template" && item.dataset.bgTemplate === state.template);
    });
  }
  function render() {
    const preset = presets[state.template] || presets.plain;
    if (state.type === "color") {
      paper.style.background = state.color || "#ffffff";
    } else {
      paper.style.background = preset.background;
      paper.style.backgroundSize = preset.size || "auto";
    }
    if (state.image) {
      if (state.image instanceof Blob) {
        if (objectUrl) URL.revokeObjectURL(objectUrl);
        objectUrl = URL.createObjectURL(state.image);
        image.src = objectUrl;
      }
      image.style.display = "block";
      image.style.width = Math.max(20, Number(state.width) || 500) + "px";
      image.style.height = Math.max(20, Number(state.height) || 500) + "px";
      image.style.left = (Number(state.x) || 0) + "px";
      image.style.top = (Number(state.y) || 0) + "px";
      image.style.opacity = String(Math.min(100, Math.max(5, Number(state.opacity) || 100)) / 100);
    } else {
      image.removeAttribute("src");
      image.style.display = "none";
      if (objectUrl) URL.revokeObjectURL(objectUrl);
      objectUrl = null;
    }
    syncControls();
  }
  function announceChange() {
    window.dispatchEvent(new Event("pixelwriterbackgroundchange"));
  }
  function setTemplate(name) {
    if (!presets[name]) return;
    state.type = "template";
    state.template = name;
    state.color = presets[name].background.startsWith("#") ? presets[name].background : "#ffffff";
    render();
    announceChange();
  }
  function openPopover() {
    popover.hidden = false;
    button.setAttribute("aria-expanded", "true");
  }
  function closePopover() {
    popover.hidden = true;
    button.setAttribute("aria-expanded", "false");
  }
  function applyImageFile(file) {
    if (!file) return;
    if (!["image/png", "image/jpeg", "image/webp", "image/gif"].includes(file.type) || file.size > 15 * 1024 * 1024) {
      updateStatus("فقط PNG، JPG، WEBP یا GIF تا سقف ۱۵ مگابایت قابل استفاده است.", true);
      imageInput.value = "";
      return;
    }
    const testUrl = URL.createObjectURL(file);
    const testImage = new Image();
    testImage.onload = () => {
      const width = testImage.naturalWidth;
      const height = testImage.naturalHeight;
      URL.revokeObjectURL(testUrl);
      state.image = file;
      state.width = width;
      state.height = height;
      state.x = Math.round((paper.clientWidth - width) / 2);
      state.y = Math.round((paper.clientHeight - height) / 2);
      state.opacity = 100;
      render();
      updateStatus("تصویر اضافه شد؛ اندازه و جایگاه آن را تنظیم کن.");
      announceChange();
    };
    testImage.onerror = () => {
      URL.revokeObjectURL(testUrl);
      updateStatus("این تصویر قابل خواندن نیست.", true);
    };
    testImage.src = testUrl;
    imageInput.value = "";
  }
  button.addEventListener("click", () => popover.hidden ? openPopover() : closePopover());
  closeButton.addEventListener("click", closePopover);
  document.addEventListener("pointerdown", event => {
    if (!control.contains(event.target)) closePopover();
  });
  document.addEventListener("keydown", event => {
    if (event.key === "Escape") closePopover();
  });
  templates.addEventListener("click", event => {
    const item = event.target.closest("[data-bg-template]");
    if (item) setTemplate(item.dataset.bgTemplate);
  });
  colorInput.addEventListener("input", () => {
    state.type = "color";
    state.color = colorInput.value;
    colorValue.textContent = state.color.toUpperCase();
    render();
    announceChange();
  });
  imageInput.addEventListener("change", () => applyImageFile(imageInput.files && imageInput.files[0]));
  for (const key of Object.keys(controls)) {
    controls[key].addEventListener("input", () => {
      state[key] = Number(controls[key].value);
      updateOutputs();
      if (state.image) {
        if (key === "width") image.style.width = state.width + "px";
        if (key === "height") image.style.height = state.height + "px";
        if (key === "x") image.style.left = state.x + "px";
        if (key === "y") image.style.top = state.y + "px";
        if (key === "opacity") image.style.opacity = String(state.opacity / 100);
      }
      announceChange();
    });
  }
  resetImage.addEventListener("click", () => {
    if (!state.image) return;
    const url = URL.createObjectURL(state.image);
    const probe = new Image();
    probe.onload = () => {
      state.width = probe.naturalWidth;
      state.height = probe.naturalHeight;
      state.x = Math.round((paper.clientWidth - state.width) / 2);
      state.y = Math.round((paper.clientHeight - state.height) / 2);
      state.opacity = 100;
      render();
      announceChange();
      URL.revokeObjectURL(url);
    };
    probe.onerror = () => URL.revokeObjectURL(url);
    probe.src = url;
  });
  removeImage.addEventListener("click", () => {
    state.image = null;
    render();
    updateStatus("تصویر پس‌زمینه حذف شد.");
    announceChange();
  });

  window.pixelWriterBackground = {
    getState() {
      return { ...state };
    },
    setState(next) {
      state = {
        type: next && (next.type === "color" || next.type === "template") ? next.type : "template",
        template: next && presets[next.template] ? next.template : "plain",
        color: next && /^#[0-9a-f]{6}$/i.test(next.color || "") ? next.color : "#ffffff",
        image: next && next.image instanceof Blob ? next.image : null,
        width: next && Number.isFinite(Number(next.width)) ? Number(next.width) : 500,
        height: next && Number.isFinite(Number(next.height)) ? Number(next.height) : 500,
        x: next && Number.isFinite(Number(next.x)) ? Number(next.x) : 0,
        y: next && Number.isFinite(Number(next.y)) ? Number(next.y) : 0,
        opacity: next && Number.isFinite(Number(next.opacity)) ? Number(next.opacity) : 100
      };
      render();
    }
  };
  render();
})();