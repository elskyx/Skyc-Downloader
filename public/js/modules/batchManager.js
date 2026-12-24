// public/js/modules/batchManager.js
import { cleanUrl } from "../utils/urlUtils.js";
import { analyzeUrl } from "../scrapers/index.js";
import { resolveDownloadUrl, needsAsyncResolving } from "../downloader/resolver.js";
import { downloadAndSaveMediaStream } from "../downloader/storage.js";
import { downloadTarget } from "../downloader/filename.js";
import { postProcessDownload } from "../downloader/postProcess.js";
import { showToast, triggerHaptic } from "../utils/index.js";
import { updateDownloadBubble } from "../ui/downloadBubble.js";

export class BatchQueueManager {
  constructor(concurrency = 3) {
    this.concurrency = concurrency;
    this.queue = [];
    this.activeWorkers = 0;
    this.isPaused = false;
    this.tasks = new Map();
  }

  enqueueLinks(urls) {
    const pending = new Set([...this.tasks.values()]
      .filter(task => ["queued", "running"].includes(task.status)).map(task => task.url));
    const valid = [...new Set(urls.map(cleanUrl))].filter(url =>
      /^https?:\/\//i.test(url) && !pending.has(url));
    if (!valid.length) {
      showToast("No new links to queue.", "info");
      return;
    }
    if (!pending.size) this.tasks.clear();

    valid.forEach((url) => {
      const taskId = `task_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;
      const task = {
        id: taskId,
        url,
        title: url,
        progress: 0,
        status: "queued", // queued, running, completed, error, cancelled
      };
      this.tasks.set(taskId, task);
      this.queue.push(task);
    });

    this.processQueue();
    updateDownloadBubble(this.getStats());
    showToast(`Added ${valid.length} items to batch queue`, "info");
  }

  getStats() {
    let completed = 0;
    let running = 0;
    const total = this.tasks.size;
    let queued = 0;
    let failed = 0;
    let progress = 0;

    this.tasks.forEach((t) => {
      if (t.status === "completed") completed++;
      if (t.status === "running") running++;
      if (t.status === "queued") queued++;
      if (t.status === "error") failed++;
      progress += t.status === "error" ? 0 : t.progress;
    });

    const percent = total ? Math.floor(progress / total) : 0;
    return {
      total,
      completed,
      queued,
      failed,
      running,
      percent,
      tasks: Array.from(this.tasks.values()),
    };
  }

  retryFailed() {
    for (const task of this.tasks.values()) {
      if (task.status !== "error") continue;
      Object.assign(task, { status: "queued", error: "", progress: 0 });
      this.queue.push(task);
    }
    this.processQueue();
  }

  async processQueue() {
    if (this.isPaused) return;

    while (this.activeWorkers < this.concurrency && this.queue.length > 0) {
      const task = this.queue.shift();
      if (!task || task.status === "cancelled") continue;

      this.activeWorkers++;
      task.status = "running";
      updateDownloadBubble(this.getStats());

      this.executeTask(task).finally(() => {
        this.activeWorkers--;
        updateDownloadBubble(this.getStats());
        this.processQueue();
      });
    }
  }

  async executeTask(task) {
    try {
      task.progress = 10;
      updateDownloadBubble(this.getStats());

      const data = await analyzeUrl(task.url);
      task.title = data.title || task.url;

      const format = data.formats?.[0] || data.photos?.[0];
      if (!format) throw new Error("No downloadable stream found");

      let downloadUrl = format.url;
      if (needsAsyncResolving(downloadUrl)) {
        downloadUrl = await resolveDownloadUrl({
          url: downloadUrl,
          updateProgress: (p) => {
            task.progress = 10 + Math.round(p * 0.4);
            updateDownloadBubble(this.getStats());
          },
        });
      }

      task.progress = 50;
      updateDownloadBubble(this.getStats());

      const target = downloadTarget(data, format);
      const saved = await downloadAndSaveMediaStream({
        ...target,
        url: downloadUrl,
        onProgress: percent => {
          const progress = Math.min(99, 50 + Math.floor(percent / 2));
          if (progress <= task.progress) return;
          task.progress = progress;
          updateDownloadBubble(this.getStats());
        },
      });
      if (saved.isExternalDispatch) {
        task.progress = 100;
        task.status = "sent to browser";
        return;
      }

      await postProcessDownload({
        title: target.title,
        sourceUrl: task.url,
        platform: data.platform,
        filename: saved.filename,
        fileSize: saved.fileSize,
        savedPath: saved.path,
        mediaType: target.kind,
        thumbnailUrl: data.thumbnail,
      });

      task.progress = 100;
      task.status = "completed";
      triggerHaptic("light");
    } catch (err) {
      console.warn("[Batch Task Error]", err);
      task.status = "error";
      task.error = err.message;
    }
  }
}

export const batchQueue = new BatchQueueManager(3);
