(() => {
  "use strict";

  const sidebar = document.getElementById("sidebar");
  const backdrop = document.getElementById("mobileBackdrop");
  const menuButton = document.getElementById("menuButton");
  const searchInput = document.getElementById("dashboardSearch");
  const appCards = [...document.querySelectorAll(".app-card")];

  // Read recent Pixel Writer documents from the same IndexedDB database.
  const recentFilesEmpty = document.getElementById("recentFilesEmpty");
  const recentFilesEmptyTitle = document.getElementById("recentFilesEmptyTitle");
  const recentFilesEmptyText = document.getElementById("recentFilesEmptyText");
  const createFirstDocument = document.getElementById("createFirstDocument");
  const recentFilesList = document.getElementById("recentFilesList");

  const WRITER_DB_NAME = "pixel-office-writer";
  const WRITER_DB_VERSION = 3;
  const RECENT_FILE_LIMIT = 10;
  const WRITER_STORE_NAME = "documents";
  let recentFilesLoading = false;
  let documentsChannel = null;
  try {
    if ("BroadcastChannel" in window) {
      documentsChannel = new BroadcastChannel("pixel-office-writer-documents");
    }
  } catch (error) {
    console.warn("Pixel Office: cross-tab document notifications are unavailable.", error);
  }

  function openWriterDatabase() {
    return new Promise((resolve, reject) => {
      if (!("indexedDB" in window)) {
        reject(new Error("مرورگر از IndexedDB پشتیبانی نمی‌کند."));
        return;
      }

      let request;
      try {
        request = window.indexedDB.open(WRITER_DB_NAME, WRITER_DB_VERSION);
      } catch (error) {
        reject(error);
        return;
      }

      request.onupgradeneeded = () => {
        const database = request.result;
        const store = database.objectStoreNames.contains(WRITER_STORE_NAME)
          ? request.transaction.objectStore(WRITER_STORE_NAME)
          : database.createObjectStore(WRITER_STORE_NAME, { keyPath: "id" });

        if (!store.indexNames.contains("updatedAt")) {
          store.createIndex("updatedAt", "updatedAt", { unique: false });
        }

        if (!database.objectStoreNames.contains("documentVersions")) {
          const versions = database.createObjectStore("documentVersions", { keyPath: "id" });
          versions.createIndex("documentId", "documentId", { unique: false });
          versions.createIndex("createdAt", "createdAt", { unique: false });
          versions.createIndex("documentIdCreatedAt", ["documentId", "createdAt"], { unique: false });
        }
      };
      request.onsuccess = () => {
        const database = request.result;
        database.onversionchange = () => database.close();
        resolve(database);
      };
      request.onerror = () => reject(request.error || new Error("بازکردن پایگاه داده ناموفق بود."));
      request.onblocked = () => reject(new Error("پایگاه داده در تب دیگری در حال به‌روزرسانی است."));
    });
  }

  function readRecentWriterDocuments(database, limit = RECENT_FILE_LIMIT) {
    return new Promise((resolve, reject) => {
      if (!database.objectStoreNames.contains(WRITER_STORE_NAME)) {
        resolve([]);
        return;
      }

      let transaction;
      try {
        transaction = database.transaction(WRITER_STORE_NAME, "readonly");
      } catch (error) {
        reject(error);
        return;
      }

      const store = transaction.objectStore(WRITER_STORE_NAME);
      if (!store.indexNames.contains("updatedAt")) {
        reject(new Error("شاخص زمان ویرایش در پایگاه داده وجود ندارد."));
        return;
      }

      const request = store.index("updatedAt").openCursor(null, "prev");
      const documents = [];
      request.onsuccess = () => {
        const cursor = request.result;
        if (!cursor || documents.length >= limit) return;
        const record = cursor.value;
        if (record && record.id && typeof record.html === "string") documents.push(record);
        cursor.continue();
      };
      transaction.oncomplete = () => resolve(documents);
      transaction.onerror = () => reject(transaction.error || request.error);
      transaction.onabort = () => reject(transaction.error || new Error("خواندن فایل‌ها لغو شد."));
    });
  }

  async function deleteWriterDocument(id) {
    const database = await openWriterDatabase();
    try {
      await new Promise((resolve, reject) => {
        const transaction = database.transaction(WRITER_STORE_NAME, "readwrite");
        transaction.objectStore(WRITER_STORE_NAME).delete(id);
        transaction.oncomplete = resolve;
        transaction.onerror = () => reject(transaction.error || new Error("حذف سند ناموفق بود."));
        transaction.onabort = () => reject(transaction.error || new Error("حذف سند لغو شد."));
      });
    } finally {
      database.close();
    }
  }

  function formatRecentFileDate(timestamp) {
    if (!timestamp || !Number.isFinite(Number(timestamp))) {
      return "زمان ویرایش نامشخص";
    }

    try {
      return new Intl.DateTimeFormat("fa-IR", {
        dateStyle: "medium",
        timeStyle: "short"
      }).format(new Date(Number(timestamp)));
    } catch {
      return new Date(Number(timestamp)).toLocaleString();
    }
  }

  function renderRecentFiles(documents) {
    recentFilesList.replaceChildren();

    const validDocuments = documents
      .filter(record => record && record.id && typeof record.html === "string")
      .sort((a, b) => Number(b.updatedAt || 0) - Number(a.updatedAt || 0))
      .slice(0, 10);

    if (!validDocuments.length) {
      recentFilesList.hidden = true;
      recentFilesEmpty.hidden = false;
      recentFilesEmptyTitle.textContent = "هنوز فایلی اینجا نیست";
      recentFilesEmptyText.textContent = "برای شروع، از دکمه «سند جدید» استفاده کن.";
      createFirstDocument.hidden = false;
      return;
    }

    recentFilesEmpty.hidden = true;
    recentFilesList.hidden = false;

    validDocuments.forEach(record => {
      const row = document.createElement("div");
      row.className = "recent-file-row";

      const link = document.createElement("a");
      link.className = "recent-file-item";
      link.href = "./apps/writer/index.html?id=" + encodeURIComponent(record.id);
      link.setAttribute("aria-label", "بازکردن سند " + (record.title || "بدون عنوان"));

      const icon = document.createElement("span");
      icon.className = "recent-file-icon";
      icon.setAttribute("aria-hidden", "true");
      icon.textContent = "W";

      const details = document.createElement("span");
      details.className = "recent-file-details";

      const title = document.createElement("strong");
      title.className = "recent-file-title";
      title.textContent = record.title || "بدون عنوان";

      const meta = document.createElement("span");
      meta.className = "recent-file-meta";
      meta.textContent = "آخرین ویرایش: " + formatRecentFileDate(record.updatedAt);

      details.append(title, meta);

      const openLabel = document.createElement("span");
      openLabel.className = "recent-file-open";
      openLabel.textContent = "بازکردن";

      const deleteButton = document.createElement("button");
      deleteButton.className = "recent-file-delete";
      deleteButton.type = "button";
      deleteButton.dataset.deleteDocumentId = record.id;
      deleteButton.dataset.documentTitle = record.title || "بدون عنوان";
      deleteButton.setAttribute("aria-label", "حذف سند " + (record.title || "بدون عنوان"));
      deleteButton.title = "حذف سند";
      deleteButton.textContent = "×";

      link.append(icon, details, openLabel);
      row.append(link, deleteButton);
      recentFilesList.append(row);
    });
  }

  async function loadRecentFiles() {
    if (recentFilesLoading) return;
    recentFilesLoading = true;

    try {
      const database = await openWriterDatabase();
      try {
        const documents = await readRecentWriterDocuments(database);
        renderRecentFiles(documents);
      } finally {
        database.close();
      }
    } catch (error) {
      console.error("Pixel Office: could not read recent Writer documents.", error);
      recentFilesList.hidden = true;
      recentFilesEmpty.hidden = false;
      recentFilesEmptyTitle.textContent = "فایل‌ها بارگذاری نشدند";
      recentFilesEmptyText.textContent = "ذخیره‌سازی مرورگر در دسترس نیست. دوباره صفحه را بارگذاری کن.";
      createFirstDocument.hidden = false;
    } finally {
      recentFilesLoading = false;
    }
  }

  loadRecentFiles();
  window.addEventListener("focus", loadRecentFiles);
  window.addEventListener("pageshow", loadRecentFiles);
  documentsChannel?.addEventListener("message", event => {
    if (event.data && event.data.type === "documents-updated") loadRecentFiles();
  });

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

  recentFilesList?.addEventListener("click", async event => {
    const deleteButton = event.target.closest("[data-delete-document-id]");
    if (!deleteButton) return;

    event.preventDefault();
    event.stopPropagation();

    const id = deleteButton.dataset.deleteDocumentId;
    const title = deleteButton.dataset.documentTitle || "بدون عنوان";
    if (!id || !window.confirm("سند «" + title + "» از این مرورگر حذف شود؟")) return;

    deleteButton.disabled = true;
    try {
      await deleteWriterDocument(id);
      documentsChannel?.postMessage({
        type: "documents-updated",
        deletedDocumentId: id
      });
      await loadRecentFiles();
      showToast("سند حذف شد.");
    } catch (error) {
      console.error("Pixel Office: deleting a Writer document failed.", error);
      deleteButton.disabled = false;
      showToast("حذف سند انجام نشد. دوباره تلاش کن.");
    }
  });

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
        window.location.href = button.id === "createFirstDocument"
          ? "./apps/writer/index.html?new=1"
          : "./apps/writer/index.html";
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
