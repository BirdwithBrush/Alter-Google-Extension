(() => {
  "use strict";
  const sendState = enabled => window.postMessage({
    type: "ALTER_ANIKAI_ADBLOCK_STATE",
    enabled: enabled === true
  }, "*");

  chrome.storage.sync.get({ adBlockEnabled: true }).then(settings => {
    sendState(settings.adBlockEnabled);
  }).catch(() => sendState(true));

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === "sync" && changes.adBlockEnabled) {
      sendState(changes.adBlockEnabled.newValue);
    }
  });
})();
