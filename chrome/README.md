# SmoothMotion

SmoothMotion is a Manifest V3 Chrome extension with separate **Videos / Media**, **Performance**, and **Ad Blocker** sections.

## Ad Blocker and browser safety (v3.5.0)
- Expanded network filtering and cosmetic ad removal.
- Right-click **Hide this item (SmoothMotion)** to remember unwanted page elements per site.
- Pause / resume protection for an individual site.
- **Redirect guard:** scores server redirects, automatic client redirects and new-tab destinations. It warns about known popunder networks, HTTPS-to-HTTP downgrades, brand look-alikes, raw IP destinations, punycode, suspicious TLDs, redirect parameters and long redirect chains. The warning page offers a one-time continue action.
- **ClickFix protection:** detects fake human-verification pages instructing visitors to open Windows Run / Terminal and paste commands. It blocks matching clipboard writes and copy operations when paired with verification language.
- **Fake CAPTCHA notification protection:** blocks notification permission requests when the page is using verification lures or when no recent user gesture exists. Recognized CAPTCHA provider frames are excluded.
- The redirect and scam protections have separate toggles in the Ad Blocker panel. Both also respect the main Ad Blocker switch and per-site pause list.

These checks are heuristic, not a live threat-intelligence service. A warning is not proof that a destination is malicious. Continue only when you independently trust the destination. If a site feature is disrupted, pause protection on that site.

## Install locally
1. Open `chrome://extensions`.
2. Enable **Developer mode**.
3. Choose **Load unpacked** and select the folder containing `manifest.json`.
4. After updating an existing installation, click **Reload** on the extension card.

## Videos / Media
Detects HTML5 video elements, reads playback FPS and dropped-frame statistics where supported, and optionally applies a subtle contrast/saturation filter. This is not optical-flow frame interpolation.

## Video rotation
- Rotate an individual HTML5 video by 90°, 180°, 270° or 360° from the Videos / Media tab.
- Select which video to rotate when a page contains multiple videos; other videos are unaffected.
- Reset restores the original orientation. Rotation remains applied when entering fullscreen.
- Keyboard shortcuts: Alt + Shift + Right Arrow rotates clockwise, Alt + Shift + Left Arrow rotates counterclockwise, and Alt + Shift + Down Arrow resets the focused/playing video (or the first video).

## Performance
Performance Boost temporarily pauses SmoothMotion video monitoring and visual effects to reduce the extension's own background overhead. Performance monitoring estimates browser animation-frame cadence and reports canvas count; it is not a hardware benchmark or a guaranteed application FPS reading. The optional latency test measures HTTP response time for the URL you provide, not the application's actual server latency.

## Privacy
Settings use Chrome storage. Custom hide selectors are stored locally. Redirect scoring runs locally in the extension service worker; the extension does not send browsing history to a remote server.

## Permissions
- `storage`: save settings and per-site preferences.
- `activeTab`, `tabs`, `contextMenus`: current-tab controls and right-click hide.
- `declarativeNetRequest`: network filtering and per-site allow rules.
- `webNavigation`, `webRequest`: inspect navigation transitions and server redirects.
- `<all_urls>`: apply page filtering and scam detection on websites.
