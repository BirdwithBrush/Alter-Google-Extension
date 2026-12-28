(() => {
  "use strict";
  if (window.__alterAnikaiPopupGuardInstalled) return;
  window.__alterAnikaiPopupGuardInstalled = true;

  let enabled = true;
  const originalOpen = window.open;

  // Block script-created tabs/popups on Anikai while leaving ordinary
  // user-clicked links and embedded video player controls untouched.
  const guardedOpen = function(url, target, features) {
    if (enabled) {
      window.postMessage({ type: "ALTER_ANIKAI_POPUP_BLOCKED" }, "*");
      return null;
    }
    return Reflect.apply(originalOpen, window, [url, target, features]);
  };

  try {
    Object.defineProperty(window, "open", {
      value: guardedOpen,
      writable: false,
      configurable: false
    });
  } catch {
    try { window.open = guardedOpen; } catch {}
  }

  window.addEventListener("message", event => {
    if (event.source !== window ||
        event.data?.type !== "ALTER_ANIKAI_ADBLOCK_STATE") return;
    enabled = event.data.enabled === true;
  });
})();
