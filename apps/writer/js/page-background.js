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
  const selection = document.getElementById("pageBackgroundSelection");
  const controls = { opacity: document.getElementById("pageBgOpacity") };
  const outputs = { opacity: document.getElementById("pageBgOpacityValue") };
  const zoomRange = document.getElementById("zoomRange");
  const zoomValue = document.getElementById("zoomValue");
  const zoomOutButton = document.getElementById("zoomOutButton");
  const zoomInButton = document.getElementById("zoomInButton");
  const zoomResetButton = document.getElementById("zoomResetButton");
  let zoom = 100;
  let dragState = null;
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
  function createImageRevision(image) {
    if (image && image.name && Number.isFinite(Number(image.lastModified))) {
      return "file-" + [image.name, image.lastModified, image.size, image.type].join("|");
    }
    if (image) return "blob-" + [image.size, image.type].join("|");
    if (window.crypto && typeof window.crypto.randomUUID === "function") {
      return window.crypto.randomUUID();
    }
    return "image-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 9);
  }
  let state = { type: "template", template: "plain", color: "#ffffff", image: null, imageRevision: null, width: 500, height: 500, x: 147, y: 120, opacity: 100 };
  let objectUrl = null;

  function updateStatus(message, error = false) {
    status.textContent = message;
    status.dataset.state = error ? "error" : "normal";
  }
  function updateOutputs() {
    outputs.opacity.textContent = numberFa.format(Number(controls.opacity.value)) + "٪";
  }
  function syncControls() {
    controls.opacity.value = String(state.opacity);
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
  function syncPageBackgrounds() {
    document.querySelectorAll(".writer-page").forEach(page => {
      page.style.background = state.image ? "transparent" : paper.style.background;
      page.style.backgroundSize = paper.style.backgroundSize || "auto";
      page.style.backgroundPosition = "top left";
    });
  }

    syncPageBackgrounds();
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
      selection.hidden = false;
      selection.style.left = image.style.left;
      selection.style.top = image.style.top;
      selection.style.width = image.style.width;
      selection.style.height = image.style.height;
    } else {
      selection.hidden = true;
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
      state.imageRevision = createImageRevision();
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
  controls.opacity.addEventListener("input", () => {
    state.opacity = Number(controls.opacity.value);
    updateOutputs();
    if (state.image) image.style.opacity = String(state.opacity / 100);
    announceChange();
  });

  function applyZoom(value) {
    zoom = Math.max(50, Math.min(200, Math.round(value / 5) * 5));
    paper.style.zoom = String(zoom / 100);
    zoomRange.value = String(zoom);
    zoomValue.textContent = numberFa.format(zoom) + "٪";
    zoomResetButton.textContent = numberFa.format(zoom) + "٪";
  }
  zoomRange.addEventListener("input", () => applyZoom(Number(zoomRange.value)));
  zoomOutButton.addEventListener("click", () => applyZoom(zoom - 10));
  zoomInButton.addEventListener("click", () => applyZoom(zoom + 10));
  zoomResetButton.addEventListener("click", () => applyZoom(100));
  const stage = document.querySelector(".paper-stage");
  stage.addEventListener("wheel", event => {
    if (!event.ctrlKey) return;
    event.preventDefault();
    applyZoom(zoom + (event.deltaY < 0 ? 5 : -5));
  }, { passive: false });
  document.addEventListener("keydown", event => {
    if ((event.ctrlKey || event.metaKey) && (event.key === "+" || event.key === "=" || event.key === "-")) {
      if (!stage.contains(document.activeElement) && !paper.contains(document.activeElement)) return;
      event.preventDefault();
      applyZoom(zoom + (event.key === "-" ? -10 : 10));
    }
  });
  applyZoom(100);

  selection.addEventListener("pointerdown", event => {
    if (!state.image) return;
    const handle = event.target.closest("[data-bg-handle]");
    const mode = handle ? handle.dataset.bgHandle : "move";
    event.preventDefault();
    event.stopPropagation();
    selection.setPointerCapture(event.pointerId);
    dragState = {
      pointerId: event.pointerId, mode,
      startX: event.clientX, startY: event.clientY,
      x: state.x, y: state.y, width: state.width, height: state.height,
      ratio: state.width / Math.max(1, state.height)
    };
  });
  selection.addEventListener("pointermove", event => {
    if (!dragState || dragState.pointerId !== event.pointerId) return;
    const dx = (event.clientX - dragState.startX) / (zoom / 100);
    const dy = (event.clientY - dragState.startY) / (zoom / 100);
    if (dragState.mode === "move") {
      state.x = Math.round(dragState.x + dx);
      state.y = Math.round(dragState.y + dy);
    } else {
      const mode = dragState.mode;
      let width = dragState.width + (mode.includes("e") ? dx : mode.includes("w") ? -dx : 0);
      let height = dragState.height + (mode.includes("s") ? dy : mode.includes("n") ? -dy : 0);
      if (event.shiftKey) {
        if (Math.abs(dx) >= Math.abs(dy)) height = width / dragState.ratio;
        else width = height * dragState.ratio;
      }
      width = Math.max(20, width);
      height = Math.max(20, height);
      state.width = Math.round(width);
      state.height = Math.round(height);
      if (mode.includes("w")) state.x = Math.round(dragState.x + dragState.width - state.width);
      if (mode.includes("n")) state.y = Math.round(dragState.y + dragState.height - state.height);
    }
    image.style.left = state.x + "px";
    image.style.top = state.y + "px";
    image.style.width = state.width + "px";
    image.style.height = state.height + "px";
    selection.style.left = image.style.left;
    selection.style.top = image.style.top;
    selection.style.width = image.style.width;
    selection.style.height = image.style.height;
  });
  function finishImageDrag(event) {
    if (!dragState || dragState.pointerId !== event.pointerId) return;
    dragState = null;
    announceChange();
  }
  selection.addEventListener("pointerup", finishImageDrag);
  selection.addEventListener("pointercancel", finishImageDrag);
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
    state.imageRevision = null;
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
        imageRevision: next && next.image instanceof Blob
          ? (typeof next.imageRevision === "string" && next.imageRevision ? next.imageRevision : createImageRevision(next.image))
          : null,
        width: next && Number.isFinite(Number(next.width)) ? Number(next.width) : 500,
        height: next && Number.isFinite(Number(next.height)) ? Number(next.height) : 500,
        x: next && Number.isFinite(Number(next.x)) ? Number(next.x) : 0,
        y: next && Number.isFinite(Number(next.y)) ? Number(next.y) : 0,
        opacity: next && Number.isFinite(Number(next.opacity)) ? Number(next.opacity) : 100
      };
      render();
    }
  };
  window.addEventListener("pixelwriterpageschange", syncPageBackgrounds);
  render();
})();