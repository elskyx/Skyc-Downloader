// public/js/app.js
import { initBgAnimation } from "./modules/bgAnimation.js";
import { initDownloadController } from "./modules/download.js";
import { initGallery } from "./modules/gallery.js";
import { renderHistory, exportHistoryJson, clearHistory } from "./modules/history.js";
import { initSettings } from "./modules/settings.js";
import { initAuthListeners, verifyAuth } from "./modules/authManager.js";
import { initClipboardWatcher } from "./modules/intents.js";
import { initDownloadBubble } from "./ui/downloadBubble.js";
import { initPlayerControls } from "./components/player.js";
import { checkOtaScraperUpdate } from "./modules/updateScrapers.js";
import { initUpdateSystem } from "./modules/update.js";
import { batchQueue } from "./modules/batchManager.js";
import { triggerHaptic, showToast } from "./utils/index.js";

document.addEventListener("DOMContentLoaded", () => {
  console.log("🚀 Booting Skyc Media Downloader...");

  const safeInit = (name, fn) => {
    try {
      fn();
    } catch (err) {
      console.error(`[Skyc Boot] Failed to init ${name}:`, err);
    }
  };

  // 1. Live Background Ambient Animation
  safeInit("bgAnimation", initBgAnimation);

  // 2. Navigation Tabs Router
  safeInit("navRouter", initNavigationRouter);

  // 3. Controllers & Features
  safeInit("downloadController", initDownloadController);
  safeInit("gallery", initGallery);
  safeInit("history", renderHistory);
  safeInit("settings", initSettings);
  safeInit("authListeners", initAuthListeners);
  safeInit("playerControls", initPlayerControls);
  safeInit("downloadBubble", () => initDownloadBubble(() => batchQueue.retryFailed()));

  // 4. Clipboard Intent Watcher
  const urlInput = document.getElementById("composerUrlInput");
  safeInit("clipboardWatcher", () => initClipboardWatcher(urlInput));

  // 5. Batch Mode Modal Listeners
  safeInit("batchModal", initBatchModal);

  // 6. History Action Buttons
  const clearHistBtn = document.getElementById("clearHistoryBtn");
  if (clearHistBtn) clearHistBtn.addEventListener("click", clearHistory);

  const exportHistBtn = document.getElementById("exportHistoryBtn");
  if (exportHistBtn) exportHistBtn.addEventListener("click", exportHistoryJson);

  // 7. Platform shortcuts
  safeInit("platformInteractions", initPlatformInteractions);

  // 8. Header Theme Toggle Switcher
  safeInit("headerThemeToggle", initHeaderThemeToggle);

  // 9. Update & Notification Engine (Monitors GitHub Releases & Repo Commits)
  safeInit("updateSystem", initUpdateSystem);

  // 10. Background OTA Scraper Patch Check (silent)
  setTimeout(() => {
    safeInit("otaCheck", () => checkOtaScraperUpdate(false));
  }, 3500);
});

function initHeaderThemeToggle() {
  const toggleBtn = document.getElementById("themeToggleBtn");
  if (!toggleBtn) return;

  const currentTheme = localStorage.getItem("skyc_theme") || "light";
  document.documentElement.setAttribute("data-theme", currentTheme);

  toggleBtn.addEventListener("click", () => {
    const isDark = document.documentElement.getAttribute("data-theme") === "dark";
    const newTheme = isDark ? "light" : "dark";

    document.documentElement.setAttribute("data-theme", newTheme);
    localStorage.setItem("skyc_theme", newTheme);

    // Sync theme settings chips
    document.querySelectorAll(".theme-chip-btn").forEach((btn) => {
      btn.classList.toggle("active", btn.getAttribute("data-theme-val") === newTheme);
    });

    triggerHaptic("light");
  });
}

function initPlatformInteractions() {
  // Clicking platform cards or pills gives instant tactile feedback, and focuses input
  const platformElements = document.querySelectorAll(".platform-card, .platform-pill");
  const composerInput = document.getElementById("composerUrlInput");
  platformElements.forEach((item) => {
    item.addEventListener("click", () => {
      const name = item.querySelector(".platform-card-name")?.textContent || item.querySelector("span")?.textContent || item.textContent.trim();

      // If clicked from another view (e.g. Platforms view), switch to home tab
      const homeTab = document.querySelector('.nav-tab-btn[data-tab="home"]');
      const homeView = document.getElementById("view-home");
      if (homeView && !homeView.classList.contains("active") && homeTab) {
        homeTab.click();
      }

      if (composerInput) {
        composerInput.focus();
        showToast(`Ready for ${name} link • Paste URL`, "info");
      }
      triggerHaptic("light");

      // Tactile press animation
      item.classList.add("is-pressed");
      setTimeout(() => item.classList.remove("is-pressed"), 180);

      // Scroll composer into view
      const composerWrapper = document.querySelector(".composer-perspective-wrapper");
      if (composerWrapper) {
        composerWrapper.scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth", block: "center" });
      }
    });
  });
}

function initNavigationRouter() {
  const tabs = document.querySelectorAll(".nav-tab-btn");
  const pages = document.querySelectorAll(".view-page");

  tabs.forEach((tab) => {
    tab.addEventListener("click", () => {
      const targetView = tab.getAttribute("data-tab");

      // Verify PIN lock before opening sensitive tabs
      if (targetView === "gallery" || targetView === "history") {
        verifyAuth(targetView.toUpperCase(), (unlocked) => {
          if (unlocked) switchView(targetView);
        });
      } else {
        switchView(targetView);
      }
    });
  });

  function switchView(target) {
    tabs.forEach((tab) => {
      const current = tab.dataset.tab === target;
      tab.classList.toggle("active", current);
      if (current) tab.setAttribute("aria-current", "page");
      else tab.removeAttribute("aria-current");
    });
    pages.forEach((p) => p.classList.toggle("active", p.id === `view-${target}`));
    triggerHaptic("light");
    document.querySelector(".views-container").scrollTop = 0;
    document.body.scrollTop = 0;
  }
}

function initBatchModal() {
  const batchToggleBtn = document.getElementById("batchToggleBtn");
  const batchModal = document.getElementById("batchModal");
  const batchCloseBtn = document.getElementById("batchModalCloseBtn");
  const batchSubmitBtn = document.getElementById("batchSubmitBtn");
  const batchTextarea = document.getElementById("batchUrlsTextarea");

  if (batchToggleBtn && batchModal) {
    batchToggleBtn.addEventListener("click", () => {
      batchModal.classList.add("active");
      triggerHaptic("light");
    });
  }

  if (batchCloseBtn && batchModal) {
    batchCloseBtn.addEventListener("click", () => {
      batchModal.classList.remove("active");
    });
  }

  if (batchSubmitBtn && batchTextarea) {
    batchSubmitBtn.addEventListener("click", () => {
      const rawText = batchTextarea.value.trim();
      if (!rawText) {
        showToast("Please enter at least one URL", "warning");
        return;
      }

      const lines = rawText.split("\n").map((l) => l.trim()).filter(Boolean);
      batchQueue.enqueueLinks(lines);

      batchTextarea.value = "";
      batchModal?.classList.remove("active");
      triggerHaptic("medium");
    });
  }
}
