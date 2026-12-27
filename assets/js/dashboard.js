(() => {
  "use strict";

  const sidebar = document.getElementById("sidebar");
  const backdrop = document.getElementById("mobileBackdrop");
  const menuButton = document.getElementById("menuButton");
  const searchInput = document.getElementById("dashboardSearch");
  const appCards = [...document.querySelectorAll(".app-card")];
  const noResults = document.getElementById("noSearchResults");
  const appDialog = document.getElementById("appDialog");
  const toast = document.getElementById("toast");
  let toastTimer;

  function openSidebar() {
    sidebar.classList.add("is-open");
    backdrop.hidden = false;
    menuButton.setAttribute("aria-expanded", "true");
    document.body.classList.add("menu-open");
  }

  function closeSidebar() {
    sidebar.classList.remove("is-open");
    backdrop.hidden = true;
    menuButton.setAttribute("aria-expanded", "false");
    document.body.classList.remove("menu-open");
  }

  menuButton?.addEventListener("click", () => {
    sidebar.classList.contains("is-open") ? closeSidebar() : openSidebar();
  });

  backdrop?.addEventListener("click", closeSidebar);

  sidebar?.querySelectorAll('a[href^="#"]').forEach((link) => {
    link.addEventListener("click", () => {
      sidebar.querySelectorAll(".nav-link").forEach((item) => {
        item.classList.toggle("active", item === link);
        if (item === link) item.setAttribute("aria-current", "page");
        else item.removeAttribute("aria-current");
      });
      closeSidebar();
    });
  });

  function showToast(message) {
    toast.textContent = message;
    toast.classList.add("show");
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => toast.classList.remove("show"), 2800);
  }

  const appInfo = {
    writer: {
      title: "Pixel Writer",
      symbol: "W",
      message: "واژه‌پرداز پیکسل آفیس در حال توسعه است. در نسخه بعدی، محیط نوشتن و ویرایش سند به این بخش اضافه می‌شود."
    },
    sheets: {
      title: "Pixel Sheets",
      symbol: "S",
      message: "ابزار صفحه گسترده در برنامه توسعه پیکسل آفیس قرار دارد و هنوز آماده استفاده نیست."
    },
    slides: {
      title: "Pixel Slides",
      symbol: "P",
      message: "ارائه‌ساز پیکسل آفیس در برنامه توسعه قرار دارد و هنوز آماده استفاده نیست."
    },
    pdf: {
      title: "Pixel PDF",
      symbol: "PDF",
      message: "ابزارهای PDF در مراحل بعدی توسعه مجموعه اضافه خواهند شد."
    }
  };

  document.querySelectorAll("[data-app]").forEach((button) => {
    button.addEventListener("click", () => {
      if (button.dataset.app === "writer") {
        window.location.href = "./apps/writer/index.html";
        return;
      }
      const item = appInfo[button.dataset.app];
      if (!item) return;
      document.getElementById("dialogTitle").textContent = item.title;
      document.getElementById("dialogSymbol").textContent = item.symbol;
      document.getElementById("dialogMessage").textContent = item.message;
      if (typeof appDialog.showModal === "function") appDialog.showModal();
      else showToast(item.message);
    });
  });

  document.querySelectorAll("[data-dialog]").forEach((button) => {
    button.addEventListener("click", () => {
      const dialog = document.getElementById(button.dataset.dialog);
      if (dialog && typeof dialog.showModal === "function") dialog.showModal();
      else showToast("این بخش در حال توسعه است.");
      closeSidebar();
    });
  });

  document.querySelectorAll("[data-close-dialog]").forEach((button) => {
    button.addEventListener("click", () => button.closest("dialog")?.close());
  });

  document.querySelectorAll("dialog").forEach((dialog) => {
    dialog.addEventListener("click", (event) => {
      if (event.target === dialog) dialog.close();
    });
  });

  searchInput?.addEventListener("input", () => {
    const query = searchInput.value.trim().toLocaleLowerCase("fa");
    let visibleCount = 0;
    appCards.forEach((card) => {
      const haystack = (card.dataset.search + " " + card.textContent).toLocaleLowerCase("fa");
      const match = !query || haystack.includes(query);
      card.hidden = !match;
      if (match) visibleCount += 1;
    });
    noResults.hidden = visibleCount !== 0;
  });

  document.addEventListener("keydown", (event) => {
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
      event.preventDefault();
      searchInput?.focus();
    }
    if (event.key === "Escape") closeSidebar();
  });
})();
