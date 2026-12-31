// public/js/modules/authManager.js
import { triggerHaptic, showToast } from "../utils/index.js";

const PIN_HASH_KEY = "skyc_stored_pin_hash";
const PIN_LEGACY_KEY = "skyc_stored_pin";
const PIN_ENABLED_KEY = "skyc_pin_lock_enabled";
const PIN_ATTEMPTS_KEY = "skyc_pin_failed_attempts";
const PIN_LOCKOUT_KEY = "skyc_pin_lockout_until";
const PIN_SALT = "skyc-pin-v1:";
const MAX_PIN_ATTEMPTS = 5;
const PIN_LOCKOUT_MS = 30_000;

let currentPinInput = "";
let pendingAuthCallback = null;

function getLockoutUntil() {
  return Number(localStorage.getItem(PIN_LOCKOUT_KEY) || "0") || 0;
}

function clearPinFailures() {
  localStorage.removeItem(PIN_ATTEMPTS_KEY);
  localStorage.removeItem(PIN_LOCKOUT_KEY);
}

function recordPinFailure() {
  const attempts = (Number(localStorage.getItem(PIN_ATTEMPTS_KEY) || "0") || 0) + 1;
  if (attempts >= MAX_PIN_ATTEMPTS) {
    localStorage.setItem(PIN_LOCKOUT_KEY, String(Date.now() + PIN_LOCKOUT_MS));
    localStorage.removeItem(PIN_ATTEMPTS_KEY);
    return true;
  }
  localStorage.setItem(PIN_ATTEMPTS_KEY, String(attempts));
  return false;
}

async function hashPin(pin) {
  if (!globalThis.crypto?.subtle?.digest) {
    throw new Error("Secure context (HTTPS or localhost) is required for PIN hashing.");
  }
  const bytes = new TextEncoder().encode(`${PIN_SALT}${pin}`);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}

export function isPinLockEnabled() {
  return localStorage.getItem(PIN_ENABLED_KEY) === "true" &&
    Boolean(localStorage.getItem(PIN_HASH_KEY) || localStorage.getItem(PIN_LEGACY_KEY));
}

export function getStoredPin() {
  return localStorage.getItem(PIN_HASH_KEY) || localStorage.getItem(PIN_LEGACY_KEY) || "";
}

export async function setStoredPin(pin) {
  if (pin && /^\d{4}$/.test(pin)) {
    const hash = await hashPin(pin);
    localStorage.setItem(PIN_HASH_KEY, hash);
    localStorage.removeItem(PIN_LEGACY_KEY);
    localStorage.setItem(PIN_ENABLED_KEY, "true");
    clearPinFailures();
  } else {
    localStorage.removeItem(PIN_HASH_KEY);
    localStorage.removeItem(PIN_LEGACY_KEY);
    localStorage.setItem(PIN_ENABLED_KEY, "false");
    sessionStorage.removeItem("skyc_session_unlocked");
    clearPinFailures();
  }
}

export async function checkStoredPin(pin) {
  if (!/^\d{4}$/.test(pin || "")) return false;
  const storedHash = localStorage.getItem(PIN_HASH_KEY);
  if (storedHash) {
    return (await hashPin(pin)) === storedHash;
  }
  const legacyPin = localStorage.getItem(PIN_LEGACY_KEY);
  if (legacyPin && pin === legacyPin) {
    await setStoredPin(pin);
    return true;
  }
  return false;
}

/**
 * Prompts user for 4-digit PIN if lock is enabled
 */
export function verifyAuth(targetName = "Content", callback = () => {}) {
  if (!isPinLockEnabled()) {
    callback(true);
    return;
  }

  // Check session unlock
  const sessionUnlocked = sessionStorage.getItem("skyc_session_unlocked") === "true";
  if (sessionUnlocked) {
    callback(true);
    return;
  }

  pendingAuthCallback = callback;
  openPinModal(targetName);
}

function openPinModal(targetName) {
  currentPinInput = "";
  updatePinDots();

  const modal = document.getElementById("pinLockModal");
  const title = document.getElementById("pinLockTitle");
  if (title) title.textContent = `Unlock ${targetName}`;
  if (modal) modal.classList.add("active");
}

function closePinModal(success = false) {
  const modal = document.getElementById("pinLockModal");
  if (modal) modal.classList.remove("active");
  currentPinInput = "";
  updatePinDots();

  if (pendingAuthCallback) {
    pendingAuthCallback(success);
    pendingAuthCallback = null;
  }
}

function updatePinDots() {
  const dots = document.querySelectorAll(".pin-dot");
  dots.forEach((dot, idx) => {
    dot.classList.toggle("filled", idx < currentPinInput.length);
  });
}

export function handlePinKeyPress(digit) {
  const lockoutUntil = getLockoutUntil();
  if (Date.now() < lockoutUntil) {
    const waitSec = Math.ceil((lockoutUntil - Date.now()) / 1000);
    showToast(`Too many wrong PINs. Try again in ${waitSec}s.`, "warning");
    return;
  }
  if (currentPinInput.length >= 4) return;
  currentPinInput += digit;
  triggerHaptic("light");
  updatePinDots();

  if (currentPinInput.length === 4) {
    setTimeout(validateEnteredPin, 100);
  }
}

export function handlePinBackspace() {
  if (currentPinInput.length > 0) {
    currentPinInput = currentPinInput.slice(0, -1);
    triggerHaptic("light");
    updatePinDots();
  }
}

async function validateEnteredPin() {
  const candidate = currentPinInput;
  if (Date.now() < getLockoutUntil()) {
    currentPinInput = "";
    updatePinDots();
    return;
  }
  try {
    if (await checkStoredPin(candidate)) {
      clearPinFailures();
      triggerHaptic("medium");
      sessionStorage.setItem("skyc_session_unlocked", "true");
      closePinModal(true);
      return;
    }
  } catch (err) {
    showToast(err.message || "Unable to verify PIN", "danger");
    currentPinInput = "";
    updatePinDots();
    return;
  }

  if (recordPinFailure()) {
    showToast("Too many wrong PINs. Locked for 30s.", "danger");
  } else {
    showToast("Incorrect PIN code", "danger");
  }
  triggerHaptic("error");
  const container = document.querySelector(".pin-pad-container");
  if (container) {
    container.style.animation = "shake 0.3s ease";
    setTimeout(() => (container.style.animation = ""), 300);
  }
  currentPinInput = "";
  updatePinDots();
}

export function initAuthListeners() {
  document.querySelectorAll(".pin-key-btn[data-key]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const key = btn.getAttribute("data-key");
      if (key === "backspace") {
        handlePinBackspace();
      } else {
        handlePinKeyPress(key);
      }
    });
  });

  const closeBtn = document.getElementById("pinLockCloseBtn");
  if (closeBtn) {
    closeBtn.addEventListener("click", () => closePinModal(false));
  }
}
