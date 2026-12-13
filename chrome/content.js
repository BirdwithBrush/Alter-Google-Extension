(() => {
  if (window.__smoothMotionInstalled) return;
  window.__smoothMotionInstalled = true;

  const defaults = {
    mediaEnabled: true, mediaEnhancement: true, mediaStrength: 35,
    targetFps: "auto", performanceEnabled: false, performanceBoost: false, performanceMonitor: true
  };
  let settings = { ...defaults };
  let performanceRaf = 0, performanceFrames = 0, performanceLast = 0, lastPerformanceFrame = 0, performanceSamples = [];
  let videoRaf = 0;
  let lastVideoFrame = 0;
  const videoStats = { fps: 0, dropped: 0, total: 0 };
  let lastStatsAt = 0;

  const clamp = (n, min, max) => Math.max(min, Math.min(max, n));

  const normalizeAngle = angle => { const raw = Number(angle) || 0; const normalized = ((raw % 360) + 360) % 360; return raw !== 0 && normalized === 0 ? 360 : normalized; };

  function isYouTubeMainVideo(video) {
    return !!video && (
      video.matches("video.html5-main-video") ||
      (location.hostname === "youtube.com" || location.hostname.endsWith(".youtube.com")) &&
      video.closest("#movie_player, .html5-video-player")
    );
  }

  const rotationResizeObservers = new WeakMap();
  const rotationStyleProperties = [
    "width", "height", "max-width", "max-height", "position",
    "left", "top", "transform", "transform-origin", "object-fit", "z-index"
  ];

  function saveRotationStyles(video) {
    if (video.dataset.smRotationStyles) return;
    const saved = {};
    for (const property of rotationStyleProperties) {
      saved[property] = {
        value: video.style.getPropertyValue(property),
        priority: video.style.getPropertyPriority(property)
      };
    }
    video.dataset.smRotationStyles = JSON.stringify(saved);
  }

  function restoreRotationStyles(video) {
    if (!video.dataset.smRotationStyles) return;
    const saved = JSON.parse(video.dataset.smRotationStyles);
    for (const property of rotationStyleProperties) {
      const item = saved[property];
      if (item && item.value) video.style.setProperty(property, item.value, item.priority);
      else video.style.removeProperty(property);
    }
    delete video.dataset.smRotationStyles;
    const observer = rotationResizeObservers.get(video);
    if (observer) observer.disconnect();
    rotationResizeObservers.delete(video);
    if (video.__smRotationParent && video.__smRotationParent.dataset.smRotationPositionSaved) {
      const parent = video.__smRotationParent;
      const original = parent.dataset.smRotationOriginalPosition || "";
      if (original) parent.style.setProperty("position", original);
      else parent.style.removeProperty("position");
      delete parent.dataset.smRotationPositionSaved;
      delete parent.dataset.smRotationOriginalPosition;
      delete video.__smRotationParent;
    }
  }

  function applyVideoRotation(video) {
    if (!video) return;
    const angle = normalizeAngle(video.dataset.smRotation || 0);
    const quarterTurn = angle % 180 !== 0;
    const wasQuarterTurn = video.dataset.smAppliedQuarterTurn === "true";

    if (angle === 0) {
      restoreRotationStyles(video);
      delete video.dataset.smAppliedQuarterTurn;
      return;
    }

    // Switching between quarter-turn and half-turn layouts must start from
    // the page's original inline dimensions and positioning.
    if (video.dataset.smRotationStyles && wasQuarterTurn !== quarterTurn) {
      restoreRotationStyles(video);
    }
    saveRotationStyles(video);
    video.dataset.smAppliedQuarterTurn = String(quarterTurn);
    const parent = video.parentElement;
    const baseWidth = video.offsetWidth || video.clientWidth || video.videoWidth;
    const baseHeight = video.offsetHeight || video.clientHeight || video.videoHeight;

    if (quarterTurn && parent) {
      // A quarter-turn changes the element's layout box as well as its orientation:
      // make its CSS width/height match the parent's height/width, then center it.
      if (video.__smRotationParent && video.__smRotationParent !== parent) {
        const previous = video.__smRotationParent;
        if (previous.dataset.smRotationPositionSaved) {
          const original = previous.dataset.smRotationOriginalPosition || "";
          if (original) previous.style.setProperty("position", original);
          else previous.style.removeProperty("position");
          delete previous.dataset.smRotationPositionSaved;
          delete previous.dataset.smRotationOriginalPosition;
        }
      }
      video.__smRotationParent = parent;
      if (!parent.dataset.smRotationPositionSaved) {
        const computedPosition = getComputedStyle(parent).position;
        if (computedPosition === "static") {
          parent.dataset.smRotationOriginalPosition = parent.style.getPropertyValue("position");
          parent.dataset.smRotationPositionSaved = "1";
          parent.style.setProperty("position", "relative");
        }
      }

      const parentWidth = parent.clientWidth || baseWidth;
      const parentHeight = parent.clientHeight || baseHeight;
      const rotatedWidth = parentHeight;
      const rotatedHeight = parentWidth;

      video.style.setProperty("position", "absolute", "important");
      video.style.setProperty("left", "50%", "important");
      video.style.setProperty("top", "50%", "important");
      video.style.setProperty("width", rotatedWidth + "px", "important");
      video.style.setProperty("height", rotatedHeight + "px", "important");
      video.style.setProperty("max-width", "none", "important");
      video.style.setProperty("max-height", "none", "important");
      video.style.setProperty("object-fit", "contain", "important");
      video.style.setProperty("transform", `translate(-50%, -50%) rotate(${angle}deg)`, "important");
      video.style.setProperty("transform-origin", "center center", "important");

      if (!rotationResizeObservers.has(video) && typeof ResizeObserver !== "undefined") {
        const observer = new ResizeObserver(() => {
          if (video.dataset.smRotation != null) applyVideoRotation(video);
        });
        observer.observe(parent);
        rotationResizeObservers.set(video, observer);
      }
    } else {
      // 180° keeps the original layout dimensions; only the orientation changes.
      video.style.setProperty("transform", `rotate(${angle}deg)`, "important");
      video.style.setProperty("transform-origin", "center center", "important");
      video.style.setProperty("width", baseWidth + "px", "important");
      video.style.setProperty("height", baseHeight + "px", "important");
    }
  }

  function applyStoredRotations() {
    document.querySelectorAll("video").forEach(video => {
      if (isYouTubeMainVideo(video) && window.__smYouTubeRotation != null &&
          !video.dataset.smRotation) {
        video.dataset.smRotation = String(window.__smYouTubeRotation);
      }
      if (video.dataset.smRotation != null) applyVideoRotation(video);
    });
  }

  function getVideosForPopup() {
    return [...document.querySelectorAll("video")].map((video, index) => ({
      index,
      label: (video.getAttribute("aria-label") || video.getAttribute("title") ||
        video.currentSrc && (() => { try { return new URL(video.currentSrc).hostname; } catch { return ""; } })() ||
        "Video " + (index + 1)).toString().slice(0, 70),
      width: video.videoWidth || video.clientWidth || 0,
      height: video.videoHeight || video.clientHeight || 0,
      rotation: normalizeAngle(video.dataset.smRotation || 0)
    }));
  }

  function setVideoRotation(index, angle) {
    const videos = [...document.querySelectorAll("video")];
    const video = videos[Number(index)];
    if (!video) return { ok: false, error: "That video is no longer on the page." };
    const normalized = normalizeAngle(angle);
    video.dataset.smRotation = String(normalized);
    if (isYouTubeMainVideo(video)) window.__smYouTubeRotation = normalized;
    applyVideoRotation(video);
    return { ok: true, rotation: normalized, videos: getVideosForPopup() };
  }

  document.addEventListener("keydown", event => {
    if (!event.altKey || !event.shiftKey || event.ctrlKey || event.metaKey) return;
    if (!["ArrowRight", "ArrowLeft", "ArrowDown"].includes(event.key)) return;
    const videos = [...document.querySelectorAll("video")];
    if (!videos.length) return;
    const active = document.activeElement;
    let index = videos.indexOf(active);
    if (index < 0) index = videos.findIndex(v => !v.paused && !v.ended);
    if (index < 0) index = 0;
    const video = videos[index];
    const current = normalizeAngle(video.dataset.smRotation || 0);
    const next = event.key === "ArrowDown" ? 0 : current + (event.key === "ArrowRight" ? 90 : -90);
    setVideoRotation(index, next);
    event.preventDefault();
  }, true);

  function applyMedia() {
    document.querySelectorAll("video").forEach(video => {
      if (!video.dataset.smOriginalFilter) {
        video.dataset.smOriginalFilter = video.style.filter || "";
      }
      if (settings.mediaEnabled && settings.mediaEnhancement && !settings.performanceBoost) {
        const strength = clamp(Number(settings.mediaStrength) || 0, 0, 100) / 100;
        const contrast = 1 + strength * 0.12;
        const saturation = 1 + strength * 0.08;
        video.style.filter = ` ${video.dataset.smOriginalFilter} contrast(${contrast}) saturate(${saturation})`.trim();
        video.style.willChange = "filter";
      } else {
        video.style.filter = video.dataset.smOriginalFilter;
        video.style.willChange = "";
      }
      if (settings.mediaEnabled && video.preload === "none") video.preload = "metadata";
    });
  }

  function startVideoMonitor() {
    if (videoRaf) return;
    const tick = now => {
      if (settings.performanceBoost || !settings.mediaEnabled) { videoRaf = 0; return; }
      const videos = [...document.querySelectorAll("video")].filter(v => !v.paused && !v.ended);
      const video = videos[0];
      if (video) {
        if (typeof video.getVideoPlaybackQuality === "function") {
          const q = video.getVideoPlaybackQuality();
          videoStats.dropped = q.droppedVideoFrames || 0;
          videoStats.total = q.totalVideoFrames || 0;
        }
        if (typeof video.requestVideoFrameCallback === "function") {
          if (!video.__smFrameCallback) {
            video.__smFrameCallback = true;
            const onFrame = (time, metadata) => {
              if (lastVideoFrame) {
                const delta = time - lastVideoFrame;
                if (delta > 0 && delta < 1000) videoStats.fps = Math.round(1000 / delta);
              }
              lastVideoFrame = time;
              if (!settings.performanceBoost && settings.mediaEnabled) video.requestVideoFrameCallback(onFrame);
              else video.__smFrameCallback = false;
            };
            video.requestVideoFrameCallback(onFrame);
          }
        }
      } else {
        videoStats.fps = 0;
        lastVideoFrame = 0;
      }
      if (now - lastStatsAt > 500) {
        lastStatsAt = now;
        chrome.runtime.sendMessage({type:"SMOOTHMOTION_STATS", stats:getStats()}).catch(()=>{});
      }
      videoRaf = requestAnimationFrame(tick);
    };
    videoRaf = requestAnimationFrame(tick);
  }

  function startPerformanceMonitor() {
    if (performanceRaf || !settings.performanceEnabled || !settings.performanceMonitor) return;
    const tick = now => {
      if (!settings.performanceEnabled || !settings.performanceMonitor) { performanceRaf = 0; return; }
      performanceFrames++;
      if (lastPerformanceFrame) {
        const interval = now - lastPerformanceFrame;
        if (interval > 0 && interval < 250 && performanceSamples.length < 180) performanceSamples.push(interval);
      }
      lastPerformanceFrame = now;
      if (!performanceLast) performanceLast = now;
      const elapsed = now - performanceLast;
      if (elapsed >= 1000) {
        const fps = Math.round(performanceFrames * 1000 / elapsed);
        const frameTime = performanceSamples.length ? performanceSamples.reduce((a,b)=>a+b,0)/performanceSamples.length : 0;
        chrome.runtime.sendMessage({type:"SMOOTHMOTION_STATS",stats:{...getStats(),performanceFps:fps,performanceFrameTime:Math.round(frameTime*10)/10}}).catch(()=>{});
        performanceFrames = 0;
        performanceLast = now;
        performanceSamples = [];
      }
      performanceRaf = requestAnimationFrame(tick);
    };
    performanceRaf = requestAnimationFrame(tick);
  }

  function getStats() {
    const canvasCount = document.querySelectorAll("canvas").length;
    const gpuAvailable = !!(navigator.gpu);
    return {
      mediaFps: videoStats.fps,
      droppedFrames: videoStats.dropped,
      totalFrames: videoStats.total,
      performanceFps: 0,
      performanceFrameTime: 0,
      gpuAvailable,
      canvasCount
    };
  }

  function applyAll() {
    applyMedia();
    if (settings.performanceBoost) {
      if (videoRaf) cancelAnimationFrame(videoRaf);
      videoRaf = 0;
    } else if (settings.mediaEnabled) {
      startVideoMonitor();
    }
    if (settings.performanceEnabled && settings.performanceMonitor) startPerformanceMonitor();
    else if (performanceRaf) { cancelAnimationFrame(performanceRaf); performanceRaf = 0; }
  }

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== "sync") return;
    for (const [key, change] of Object.entries(changes)) settings[key] = change.newValue;
    applyAll();
  });

  chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (message?.type === "SMOOTHMOTION_ROTATE_GET_VIDEOS") {
      sendResponse({ videos: getVideosForPopup() });
      return true;
    }
    if (message?.type === "SMOOTHMOTION_ROTATE_SET") {
      sendResponse(setVideoRotation(message.index, message.angle));
      return true;
    }
    if (message?.type === "SMOOTHMOTION_GET_STATS") {
      sendResponse(getStats());
      return true;
    }
  });

  chrome.storage.sync.get(defaults).then(value => {
    settings = {...defaults, ...value};
    applyAll();
  });

  const observer = new MutationObserver(records => {
    let videoTreeChanged = false;
    for (const record of records) {
      if (record.type === "childList") videoTreeChanged = true;
      if (record.type === "attributes" && record.target instanceof HTMLVideoElement &&
          record.target.dataset.smRotation != null) {
        applyVideoRotation(record.target);
      }
    }
    if (videoTreeChanged) {
      if (settings.mediaEnabled && !settings.performanceBoost) applyMedia();
      applyStoredRotations();
    }
  });
  observer.observe(document.documentElement, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ["style"]
  });
  applyStoredRotations();
  document.addEventListener("fullscreenchange", () => {
    document.querySelectorAll("video[data-sm-rotation]").forEach(applyVideoRotation);
  });
})();