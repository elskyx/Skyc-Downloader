// public/js/ui/downloadBubble.js
import { triggerHaptic } from "../utils/index.js";

const CIRCLE_CIRCUMFERENCE = 2 * Math.PI * 22; // r=22 -> ~138.23

let hideTimer;

export function initDownloadBubble(retryFailed) {
  document.getElementById("retryFailedBtn")?.addEventListener("click", retryFailed);
  const triggerBtn = document.getElementById("bubbleTriggerBtn");
  const tray = document.getElementById("bubbleDropupTray");

  if (triggerBtn && tray) {
    triggerBtn.addEventListener("click", () => {
      tray.classList.toggle("open");
      triggerHaptic("light");
    });
  }

  // Close when clicking outside
  document.addEventListener("click", (e) => {
    const widget = document.getElementById("floatingDownloadWidget");
    if (widget && !widget.contains(e.target) && tray?.classList.contains("open")) {
      tray.classList.remove("open");
    }
  });
}

/**
 * Updates progress ring, badge count, and tasks in dropup tray
 */
export function updateDownloadBubble(stats) {
  const widget = document.getElementById("floatingDownloadWidget");
  const circleBar = document.getElementById("bubbleProgressBar");
  const badge = document.getElementById("bubbleBadgeCount");
  const taskList = document.getElementById("trayTasksList");

  if (!widget) return;

  clearTimeout(hideTimer);
  const activeCount = stats.running + stats.queued;
  const retry = document.getElementById("retryFailedBtn");
  if (retry) retry.hidden = !stats.failed;
  widget.style.display = stats.total ? "flex" : "none";
  if (stats.total && !activeCount && !stats.failed) {
    hideTimer = setTimeout(() => {
      widget.style.display = "none";
      document.getElementById("bubbleDropupTray")?.classList.remove("open");
    }, 5000);
  }

  // Update circular progress SVG
  if (circleBar) {
    const offset = CIRCLE_CIRCUMFERENCE - (stats.percent / 100) * CIRCLE_CIRCUMFERENCE;
    circleBar.style.strokeDashoffset = offset;
    circleBar.style.strokeDasharray = CIRCLE_CIRCUMFERENCE;
  }

  // Update badge count
  if (badge) {
    badge.textContent = activeCount || stats.failed;
    badge.style.display = activeCount || stats.failed ? "flex" : "none";
  }

  if (!taskList) return;
  taskList.replaceChildren(...stats.tasks.map(task => {
    const item = document.createElement("div");
    item.className = "tray-task-item";
    item.innerHTML = `
      <div class="tray-task-header">
        <div class="tray-task-name"></div>
        <div class="tray-task-status"></div>
      </div>
      <div class="progress-bar-container"><div class="progress-bar-fill"></div></div>`;
    const name = item.querySelector(".tray-task-name");
    name.title = name.textContent = task.title;
    item.querySelector(".tray-task-status").textContent = task.status === "running"
      ? `RUNNING (${task.progress}%)` : task.status.toUpperCase();
    item.querySelector(".progress-bar-fill").style.width = `${task.progress}%`;
    if (task.error) {
      const message = document.createElement("div");
      message.className = "tray-task-error";
      message.textContent = task.error;
      item.append(message);
    }
    return item;
  }));
}
