const defaults = {
  mediaEnabled:true, mediaEnhancement:true, mediaStrength:35, targetFps:"auto", pausedSites:[], siteAllowlist:[],
  performanceEnabled:false, performanceBoost:false, performanceMonitor:true, latencyEndpoint:"", adBlockEnabled:true, redirectGuardEnabled:true, scamProtectionEnabled:true
};
const legacyPerformanceKeys = {
  gamingEnabled:"performanceEnabled",
  gameBoost:"performanceBoost",
  gameMonitor:"performanceMonitor",
  pingEndpoint:"latencyEndpoint"
};
async function readSettingsWithMigration() {
  const stored = await chrome.storage.sync.get(null);
  const migrated = {};
  for (const [oldKey,newKey] of Object.entries(legacyPerformanceKeys)) {
    if (stored[newKey] === undefined && stored[oldKey] !== undefined) migrated[newKey] = stored[oldKey];
  }
  if (Object.keys(migrated).length) await chrome.storage.sync.set(migrated);
  await chrome.storage.sync.remove(Object.keys(legacyPerformanceKeys));
  return {...stored,...migrated};
}
const $ = id => document.getElementById(id);
const controls = ["mediaEnabled","mediaEnhancement","mediaStrength","targetFps","performanceEnabled","performanceBoost","performanceMonitor","latencyEndpoint","adBlockEnabled","redirectGuardEnabled","scamProtectionEnabled"];

async function load() {
  const values = {...defaults, ...(await readSettingsWithMigration())};
  for (const id of controls) $(id).value = values[id];
  for (const id of ["mediaEnabled","mediaEnhancement","performanceEnabled","performanceBoost","performanceMonitor","adBlockEnabled","redirectGuardEnabled","scamProtectionEnabled"]) $(id).checked = !!values[id];
  $("strengthValue").textContent = values.mediaStrength + "%";
  $("blockStatus").textContent = values.adBlockEnabled ? "On" : "Off";
  await refreshAdblockSite();
  await renderAllowedSites(values.siteAllowlist || []);
  await setAdRules(values.adBlockEnabled);
  updateEnabled();
  refreshStats();
  refreshRotationVideos();
}
function updateEnabled() {
  $("mediaEnhancement").disabled = !$("mediaEnabled").checked;
  $("mediaStrength").disabled = !$("mediaEnabled").checked || !$("mediaEnhancement").checked;
  $("performanceBoost").disabled = !$("performanceEnabled").checked;
  $("performanceMonitor").disabled = !$("performanceEnabled").checked;
}
async function setAdRules(enabled) {
  await chrome.declarativeNetRequest.updateEnabledRulesets({
    enableRulesetIds: enabled ? ["basic_adblock"] : [],
    disableRulesetIds: enabled ? [] : ["basic_adblock"]
  });
}
async function save(id, value) {
  if (id === "adBlockEnabled") {
    try {
      await setAdRules(value);
      $("blockStatus").textContent = value ? "On" : "Off";
    } catch (error) {
      $("adBlockEnabled").checked = !value;
      $("status").textContent = "Ad blocker error: " + error.message;
      return;
    }
  }
  await chrome.storage.sync.set({[id]:value});
  $("status").textContent = "Saved.";
  updateEnabled();
}
for (const id of controls) {
  const el = $(id);
  el.addEventListener("change", () => save(id, el.type === "checkbox" ? el.checked : el.type === "range" ? Number(el.value) : el.value));
}
$("mediaStrength").addEventListener("input", () => $("strengthValue").textContent = $("mediaStrength").value + "%");
document.querySelectorAll(".tab").forEach(tab => tab.addEventListener("click", () => {
  document.querySelectorAll(".tab").forEach(x=>x.classList.toggle("active",x===tab));
  document.querySelectorAll(".panel").forEach(x=>x.classList.toggle("active",x.id===tab.dataset.tab+"-panel"));
}));
async function refreshRotationVideos() {
  const select = $("rotationVideo");
  const status = $("rotationStatus");
  try {
    const [tab] = await chrome.tabs.query({active:true,currentWindow:true});
    if (!tab?.id || !/^https?:/.test(tab.url || "")) throw new Error("Open a webpage containing a video.");
    const response = await chrome.tabs.sendMessage(tab.id,{type:"SMOOTHMOTION_ROTATE_GET_VIDEOS"});
    const videos = response?.videos || [];
    const previous = select.value;
    select.replaceChildren();
    videos.forEach(video => {
      const option = document.createElement("option");
      option.value = String(video.index);
      const dimensions = video.width && video.height ? ` · ${video.width}×${video.height}` : "";
      option.textContent = `${video.index + 1}. ${video.label}${dimensions} · ${video.rotation}°`;
      select.append(option);
    });
    if (!videos.length) {
      const option = document.createElement("option");
      option.value = "0"; option.textContent = "No videos detected";
      select.append(option);
      status.textContent = "No HTML5 videos found on this page.";
      setRotationButtonsEnabled(false);
      return;
    }
    select.value = videos.some(v => String(v.index) === previous) ? previous : "0";
    status.textContent = `${videos.length} video${videos.length === 1 ? "" : "s"} detected. Select one to rotate.`;
    setRotationButtonsEnabled(true);
  } catch (error) {
    select.replaceChildren();
    const option = document.createElement("option");
    option.value = "0"; option.textContent = "Video controls unavailable";
    select.append(option);
    status.textContent = error.message || "Reload the page to enable video controls.";
    setRotationButtonsEnabled(false);
  }
}
function setRotationButtonsEnabled(enabled) {
  document.querySelectorAll("[data-rotation], #resetRotation").forEach(button => button.disabled = !enabled);
}
async function applyRotation(angle) {
  const [tab] = await chrome.tabs.query({active:true,currentWindow:true});
  if (!tab?.id) return;
  try {
    const result = await chrome.tabs.sendMessage(tab.id,{
      type:"SMOOTHMOTION_ROTATE_SET",
      index:Number($("rotationVideo").value),
      angle
    });
    if (!result?.ok) throw new Error(result?.error || "Could not rotate this video.");
    $("rotationStatus").textContent = angle === 0 ? "Rotation reset." : `Video rotated to ${result.rotation}°.`;
    await refreshRotationVideos();
  } catch {
    $("rotationStatus").textContent = "Video controls unavailable. Reload this webpage and try again.";
    setRotationButtonsEnabled(false);
  }
}
document.querySelectorAll("[data-rotation]").forEach(button =>
  button.addEventListener("click", () => applyRotation(Number(button.dataset.rotation))));
$("resetRotation").addEventListener("click", () => applyRotation(0));
$("rotationVideo").addEventListener("change", refreshRotationVideos);

async function refreshStats() {
  $("gpuStatus").textContent = "Check on page";
  try {
    const [tab] = await chrome.tabs.query({active:true,currentWindow:true});
    if (!tab?.id || !/^https?:/.test(tab.url||"")) return;
    const stats = await chrome.tabs.sendMessage(tab.id,{type:"SMOOTHMOTION_GET_STATS"});
    $("mediaFps").textContent = stats.mediaFps ? stats.mediaFps : "—";
    $("droppedFrames").textContent = stats.droppedFrames ?? "—";
    $("gpuStatus").textContent = stats.gpuAvailable ? "WebGPU available" : "Not detected";
    $("performanceFps").textContent = stats.performanceFps || "—";
    $("frameTime").textContent = stats.performanceFrameTime ? stats.performanceFrameTime+" ms" : "—";
    $("canvasCount").textContent = stats.canvasCount ?? "—";
  } catch { $("gpuStatus").textContent = "Unavailable"; }
}
$("latencyButton").addEventListener("click", async () => {
  const endpoint = $("latencyEndpoint").value.trim();
  if (!endpoint) { $("latencyResult").textContent = "Enter an endpoint URL first."; return; }
  let url;
  try { url = new URL(endpoint); if (!["http:","https:"].includes(url.protocol)) throw new Error(); }
  catch { $("latencyResult").textContent = "Enter a valid HTTP or HTTPS URL."; return; }
  $("latencyButton").disabled = true;
  $("latencyResult").textContent = "Testing…";
  const samples = [];
  for (let i=0;i<5;i++) {
    const start = performance.now();
    try {
      await new Promise((resolve,reject) => {
        const img = new Image();
        const timer = setTimeout(()=>{img.src="";reject(new Error("timeout"));},4000);
        img.onload = img.onerror = () => {clearTimeout(timer);resolve();};
        img.src = url.href + (url.search ? "&" : "?") + "_sm_ping=" + Date.now() + "_" + i;
      });
      samples.push(performance.now()-start);
    } catch {}
  }
  $("latencyButton").disabled = false;
  if (!samples.length) { $("latencyResult").textContent = "No response. Check the URL and try again."; return; }
  const avg = samples.reduce((a,b)=>a+b,0)/samples.length;
  const jitter = samples.length>1 ? samples.slice(1).reduce((a,b,i)=>a+Math.abs(b-samples[i]),0)/(samples.length-1) : 0;
  $("latencyResult").textContent = `HTTP response: ${Math.round(avg)} ms average · ${Math.round(jitter)} ms jitter (${samples.length}/5 replies)`;
});
chrome.runtime.onMessage.addListener(message => {
  if (message?.type === "SMOOTHMOTION_STATS") {
    const s = message.stats;
    $("mediaFps").textContent = s.mediaFps || "—";
    $("droppedFrames").textContent = s.droppedFrames ?? "—";
    $("performanceFps").textContent = s.performanceFps || "—";
    $("frameTime").textContent = s.performanceFrameTime ? s.performanceFrameTime+" ms" : "—";
    $("canvasCount").textContent = s.canvasCount ?? "—";
  }
});
async function refreshAdblockSite() {
  try {
    const [tab]=await chrome.tabs.query({active:true,currentWindow:true});
    if(!tab?.url || !/^https?:/.test(tab.url)) {
      $("siteStatus").textContent="Open a website to use site-specific controls.";
      $("pauseSite").disabled=true;
      $("clearHides").hidden=true;
      return;
    }
    const state=await chrome.runtime.sendMessage({type:"SMOOTHMOTION_GET_ADBLOCK_STATE",url:tab.url});
    $("siteStatus").textContent=state.paused ? "Protection is paused on "+state.site+"." : "Protection is active on "+state.site+".";
    $("pauseSite").disabled=false;
    $("pauseSite").textContent=state.paused ? "Resume protection on "+state.site : "Pause protection on "+state.site;
    $("clearHides").hidden=!state.hiddenCount;
    $("clearHides").textContent="Restore "+state.hiddenCount+" hidden item"+(state.hiddenCount===1?"":"s");
    $("pauseSite").onclick=async()=>{
      await chrome.runtime.sendMessage({type:"SMOOTHMOTION_TOGGLE_SITE",site:state.site});
      await refreshAdblockSite();
    };
    $("clearHides").onclick=async()=>{
      await chrome.runtime.sendMessage({type:"SMOOTHMOTION_CLEAR_CUSTOM_HIDES",site:state.site});
      try{await chrome.tabs.reload(tab.id);}catch{}
      await refreshAdblockSite();
    };
  } catch {
    $("siteStatus").textContent="Site controls unavailable on this page.";
    $("pauseSite").disabled=true;
  }
}
function normalizeAllowedDomain(raw) {
  let value=String(raw||"").trim();
  if(!value)return "";
  if(!/^https?:\/\//i.test(value))value="https://"+value;
  try {
    const url=new URL(value);
    if(!["http:","https:"].includes(url.protocol)||!url.hostname.includes("."))return "";
    return url.hostname.toLowerCase().replace(/^www\./,"").replace(/\.$/,"");
  } catch { return ""; }
}
async function renderAllowedSites(sites) {
  const list=$("allowedSitesList");
  list.replaceChildren();
  const unique=[...new Set(sites)].sort();
  $("allowlistStatus").textContent=unique.length ? unique.length+" site"+(unique.length===1?"":"s")+" excluded from ad blocking." : "No sites added.";
  for(const domain of unique) {
    const li=document.createElement("li");
    const label=document.createElement("span");label.textContent=domain;
    const remove=document.createElement("button");remove.type="button";remove.className="remove-allowed";remove.textContent="Remove";
    remove.addEventListener("click",async()=>{
      const next=unique.filter(x=>x!==domain);
      await chrome.storage.sync.set({siteAllowlist:next});
      await renderAllowedSites(next);
      $("status").textContent="Removed "+domain+" from the allowlist.";
    });
    li.append(label,remove);list.append(li);
  }
}
async function addAllowedSite() {
  const domain=normalizeAllowedDomain($("allowSiteInput").value);
  if(!domain){$("allowlistStatus").textContent="Enter a valid domain, for example example.com.";return;}
  const {siteAllowlist=[]}=await chrome.storage.sync.get({siteAllowlist:[]});
  if(siteAllowlist.includes(domain)){$("allowlistStatus").textContent=domain+" is already allowed.";return;}
  if(siteAllowlist.length>=100){$("allowlistStatus").textContent="The allowlist is full (100 sites).";return;}
  const next=[...siteAllowlist,domain];
  await chrome.storage.sync.set({siteAllowlist:next});
  $("allowSiteInput").value="";
  await renderAllowedSites(next);
  $("status").textContent="Added "+domain+" to the allowlist.";
}
$("addAllowedSite").addEventListener("click",addAllowedSite);
$("allowSiteInput").addEventListener("keydown",event=>{if(event.key==="Enter")addAllowedSite();});

load();
