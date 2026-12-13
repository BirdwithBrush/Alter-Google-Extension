const DEFAULTS = {
  mediaEnabled:true, mediaEnhancement:true, mediaStrength:35, targetFps:"auto",
  performanceEnabled:false, performanceBoost:false, performanceMonitor:true, latencyEndpoint:"",
  adBlockEnabled:true, pausedSites:[], siteAllowlist:[], redirectGuardEnabled:true, scamProtectionEnabled:true
};
const MULTI = new Set(["co.uk","org.uk","ac.uk","gov.uk","com.au","co.nz","co.jp","co.in","com.br","co.za","org.za","gov.za","ac.za","co.ke","com.ng","co.tz","co.ug","co.zw","co.bw","com.gh","com.eg","co.zm"]);
function siteOf(host) {
  const p=(host||"").toLowerCase().replace(/\.$/,"").split(".");
  if(p.length<=2)return p.join(".");
  return MULTI.has(p.slice(-2).join("."))?p.slice(-3).join("."):p.slice(-2).join(".");
}
async function applyPausedSites() {
  const {pausedSites=[]}=await chrome.storage.sync.get({pausedSites:[]});
  const domains=[...new Set(pausedSites.filter(x=>typeof x==="string"&&x.includes(".")))].slice(0,100);
  const addRules=domains.length?[{id:10000,priority:100,action:{type:"allow"},condition:{initiatorDomains:domains,resourceTypes:["main_frame","sub_frame","stylesheet","script","image","font","object","xmlhttprequest","ping","csp_report","media","websocket","other"]}}]:[];
  await chrome.declarativeNetRequest.updateDynamicRules({removeRuleIds:[10000],addRules});
}
async function applySiteAllowlist() {
  const {siteAllowlist=[]}=await chrome.storage.sync.get({siteAllowlist:[]});
  const domains=[...new Set(siteAllowlist.filter(x=>typeof x==="string"&&/^[a-z0-9.-]+$/i.test(x)&&x.includes(".")).map(x=>x.toLowerCase()))].slice(0,100);
  const resourceTypes=["main_frame","sub_frame","stylesheet","script","image","font","object","xmlhttprequest","ping","csp_report","media","websocket","other"];
  const addRules=domains.length?[
    {id:11000,priority:1000,action:{type:"allow"},condition:{requestDomains:domains,resourceTypes}},
    {id:11001,priority:1000,action:{type:"allow"},condition:{initiatorDomains:domains,resourceTypes}}
  ]:[];
  await chrome.declarativeNetRequest.updateDynamicRules({removeRuleIds:[11000,11001],addRules});
}
async function setupMenu(){
  try{await chrome.contextMenus.removeAll();chrome.contextMenus.create({id:"smoothmotion-hide-item",title:"Hide this item (Alter)",contexts:["all"]});}catch{}
}
async function migratePerformanceSettings() {
  const legacy = {gamingEnabled:"performanceEnabled",gameBoost:"performanceBoost",gameMonitor:"performanceMonitor",pingEndpoint:"latencyEndpoint"};
  const stored = await chrome.storage.sync.get(null), updates = {};
  for (const [oldKey,newKey] of Object.entries(legacy)) {
    if (stored[newKey] === undefined && stored[oldKey] !== undefined) updates[newKey] = stored[oldKey];
  }
  if (Object.keys(updates).length) await chrome.storage.sync.set(updates);
  await chrome.storage.sync.remove(Object.keys(legacy));
}
chrome.runtime.onInstalled.addListener(async()=>{
  await migratePerformanceSettings();
  const current=await chrome.storage.sync.get(null),missing={};
  for(const [k,v] of Object.entries(DEFAULTS))if(current[k]===undefined)missing[k]=v;
  if(Object.keys(missing).length)await chrome.storage.sync.set(missing);
  await applyPausedSites();await applySiteAllowlist();await setupMenu();
});
chrome.runtime.onStartup.addListener(async()=>{await migratePerformanceSettings();applyPausedSites();applySiteAllowlist();setupMenu();});
chrome.storage.onChanged.addListener((changes,area)=>{if(area==="sync"&&changes.pausedSites)applyPausedSites().catch(()=>{});if(area==="sync"&&changes.siteAllowlist)applySiteAllowlist().catch(()=>{});});
chrome.contextMenus.onClicked.addListener(async(info,tab)=>{
  if(info.menuItemId!=="smoothmotion-hide-item"||!tab?.id)return;
  const key="contextTarget:"+tab.id,stored=await chrome.storage.session.get(key),target=stored[key];
  if(!target?.selector||!target?.site)return;
  const {customHides={}}=await chrome.storage.local.get({customHides:{}});
  customHides[target.site]=[...new Set([...(customHides[target.site]||[]),target.selector])].slice(-100);
  await chrome.storage.local.set({customHides});
  try{await chrome.tabs.sendMessage(tab.id,{type:"SMOOTHMOTION_APPLY_CUSTOM_HIDES",selectors:customHides[target.site]});}catch{}
});
chrome.runtime.onMessage.addListener((message,sender,sendResponse)=>{
  (async()=>{
    if(message?.type==="SMOOTHMOTION_GET_SETTINGS")return chrome.storage.sync.get(DEFAULTS);
    if(message?.type==="SMOOTHMOTION_CONTEXT_TARGET"){
      let site="";try{site=siteOf(new URL(sender.url||"").hostname);}catch{}
      if(site&&typeof message.selector==="string"&&message.selector.length<1000)
        await chrome.storage.session.set({["contextTarget:"+sender.tab?.id]:{selector:message.selector,site}});
      return {ok:true};
    }
    if(message?.type==="SMOOTHMOTION_GET_ADBLOCK_STATE"){
      let site="";try{site=siteOf(new URL(message.url||sender.url||"").hostname);}catch{}
      const [settings,local]=await Promise.all([chrome.storage.sync.get({pausedSites:[]}),chrome.storage.local.get({customHides:{}})]);
      return {site,paused:settings.pausedSites.includes(site),hiddenCount:(local.customHides[site]||[]).length};
    }
    if(message?.type==="SMOOTHMOTION_TOGGLE_SITE"){
      const site=siteOf(String(message.site||""));if(!site)return {ok:false};
      const {pausedSites=[]}=await chrome.storage.sync.get({pausedSites:[]});
      const next=pausedSites.includes(site)?pausedSites.filter(x=>x!==site):[...pausedSites,site].slice(-100);
      await chrome.storage.sync.set({pausedSites:next});await applyPausedSites();
      return {ok:true,paused:next.includes(site)};
    }
    if(message?.type==="SMOOTHMOTION_GET_CUSTOM_HIDES"){
      let site="";try{site=siteOf(new URL(sender.url||"").hostname);}catch{}
      const {customHides={}}=await chrome.storage.local.get({customHides:{}});
      return {selectors:customHides[site]||[]};
    }
    if(message?.type==="SMOOTHMOTION_CLEAR_CUSTOM_HIDES"){
      const site=siteOf(String(message.site||""));const {customHides={}}=await chrome.storage.local.get({customHides:{}});
      delete customHides[site];await chrome.storage.local.set({customHides});return {ok:true};
    }
    return {};
  })().then(sendResponse).catch(e=>sendResponse({error:String(e)}));
  return true;
});


// --- AegisGuard-inspired navigation risk scoring and warning flow ---
const WARNING_URL = chrome.runtime.getURL("warning.html");
const POPUNDER_DOMAINS = new Set([
 "popads.net","popcash.net","propellerads.com","propellerclick.com","onclickads.net","onclkds.com",
 "adsterra.com","exoclick.com","exosrv.com","juicyads.com","hilltopads.net","clickadu.com","adcash.com",
 "ad-maven.com","galaksion.com","evadav.com","popmyads.com","adspyglass.com","yllix.com","zeropark.com",
 "clickaine.com","trafficjunky.net","cleverwebserver.com","rollerads.com","pushground.com","richads.com",
 "acscdn.com","signorywatter.com","monetag.com","highperformanceformat.com","profitablecpmrate.com",
 "effectivegatecpm.com"
]);
const SUSPICIOUS_TLDS = new Set(["zip","mov","top","xyz","click","link","gq","ml","cf","tk","ga","work","rest","cam","icu","buzz","monster","cyou","sbs","lol","quest","bond","cfd","country","kim","loan","win","bid","review","party","racing","download","stream"]);
const BRAND_DOMAINS = {
 paypal:["paypal.com","paypal.me","paypalobjects.com"],google:["google.com","googleapis.com","googleusercontent.com","googlevideo.com","googlemail.com"],
 gmail:["gmail.com","google.com"],youtube:["youtube.com","youtu.be","youtube-nocookie.com","youtubekids.com"],
 microsoft:["microsoft.com","microsoftonline.com","microsoft365.com","live.com","office.com"],outlook:["outlook.com","live.com","office.com","microsoft.com"],
 apple:["apple.com","icloud.com"],amazon:["amazon.com","amazonaws.com","amazon.co.uk","amazon.de","amazon.co.za"],
 facebook:["facebook.com","facebook.net","fbcdn.net","fb.com"],instagram:["instagram.com","cdninstagram.com"],
 whatsapp:["whatsapp.com","whatsapp.net"],netflix:["netflix.com","netflix.net"],linkedin:["linkedin.com","licdn.com"],
 dropbox:["dropbox.com","dropboxusercontent.com"],docusign:["docusign.com","docusign.net"],binance:["binance.com"],
 coinbase:["coinbase.com"],metamask:["metamask.io"],steam:["steampowered.com","steamcommunity.com","steam.com"],
 absa:["absa.co.za","absa.africa"],fnb:["fnb.co.za","fnb.com"],standardbank:["standardbank.co.za","standardbank.com"],
 capitec:["capitecbank.co.za"],nedbank:["nedbank.co.za"],safaricom:["safaricom.co.ke"],mpesa:["safaricom.co.ke","vodacom.co.za"]
};
const MULTI_SUFFIXES = new Set(["co.uk","org.uk","ac.uk","gov.uk","com.au","net.au","org.au","co.nz","co.jp","co.in","gov.in","com.br","com.mx","com.cn","com.tr","com.sg","com.my","co.id","com.ar","co.za","org.za","gov.za","ac.za","net.za","co.ke","or.ke","go.ke","ac.ke","com.ng","gov.ng","org.ng","edu.ng","co.tz","go.tz","co.ug","co.zw","co.bw","com.gh","gov.gh","com.eg","co.zm","co.mz","com.et","co.rw","gov.rw"]);
function registrable(host){
 const h=(host||"").toLowerCase().replace(/\.$/,"");
 if(!h||/^\d{1,3}(\.\d{1,3}){3}$/.test(h)||h.includes(":"))return h;
 const p=h.split(".");if(p.length<=2)return h;
 return MULTI_SUFFIXES.has(p.slice(-2).join("."))?p.slice(-3).join("."):p.slice(-2).join(".");
}
function isPrivateHostRisk(host){return host==="localhost"||!host.includes(".")||/^(127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(host)||/\.(local|lan|home|internal|test|localhost)$/.test(host);}
function brandLookalike(host){
 const site=registrable(host),label=site.split(".")[0],tld=site.split(".").pop();
 const normalized=host.replace(/0/g,"o").replace(/1/g,"l").replace(/3/g,"e").replace(/5/g,"s").replace(/rn/g,"m").replace(/vv/g,"w");
 for(const [brand,official] of Object.entries(BRAND_DOMAINS)){
  if(!new RegExp("(^|[.-])"+brand+"([.-]|[0-9]|$)").test(host)&&!new RegExp("(^|[.-])"+brand+"([.-]|[0-9]|$)").test(normalized))continue;
  if(official.includes(site)||tld===brand||(label===brand&&!SUSPICIOUS_TLDS.has(tld)))continue;
  return brand;
 }
 return null;
}
function scoreNavigation(from,to,kind,hops=0){
 const reasons=[];let score=0;const add=(n,s)=>{score+=n;reasons.push(s);};
 let target,source=null;try{target=new URL(to);}catch{return {score:0,reasons,crossSite:false};}
 try{source=from?new URL(from):null;}catch{}
 const host=target.hostname.toLowerCase();
 if(target.username||target.password)add(45,"The address hides its real destination using user@host syntax.");
 if(source?.protocol==="https:"&&target.protocol==="http:"&&!isPrivateHostRisk(host))add(55,"The redirect downgrades HTTPS to unencrypted HTTP.");
 const cross=!source||registrable(source.hostname)!==registrable(host);
 if(cross){
  if([...POPUNDER_DOMAINS].some(d=>host===d||host.endsWith("."+d)))add(70,"The destination is a known popunder or malvertising network.");
  const brand=brandLookalike(host);if(brand)add(60,"The domain may be impersonating "+brand+".");
  if((/^\\d{1,3}(\\.\\d{1,3}){3}$/.test(host)||host.includes(":"))&&!isPrivateHostRisk(host))add(35,"The destination uses a raw IP address rather than a domain.");
  if(host.split(".").some(x=>x.startsWith("xn--")))add(30,"The domain contains encoded international characters that can disguise look-alike letters.");
  const tld=host.split(".").pop();if(SUSPICIOUS_TLDS.has(tld))add(20,"The domain uses the high-abuse ."+tld+" ending.");
  if(target.port&&target.port!=="80"&&target.port!=="443")add(10,"The destination uses a non-standard port.");
  if(kind==="client")add(15,"The page navigated to another site automatically rather than through a normal link.");
  if(kind==="popup")add(10,"A new tab or window opened on another site.");
  if(/[?&](url|u|redirect|redir|dest|destination|goto|target|return|next)=(https?|%2f%2f|https?%3a)/i.test(target.search))add(10,"The URL appears to bounce through another redirect.");
  if(hops>=4)add(20,"The navigation is part of a long redirect chain ("+hops+" sites).");
 }
 return {score,reasons,crossSite:cross};
}
async function isProtectionPaused(url){
 let host="";try{host=new URL(url).hostname;}catch{return false;}
 const {pausedSites=[]}=await chrome.storage.sync.get({pausedSites:[]});
 return pausedSites.includes(registrable(host));
}
function riskWarningUrl(reason,from,to,score,reasons){
 const q=new URLSearchParams({reason,from:from||"",score:String(score),why:reasons.join("|")});
 q.set("url",to);return WARNING_URL+"?"+q.toString();
}
async function showRiskWarning(tabId,from,to,verdict,reason="redirect"){
 if(tabId<0||!/^https?:/i.test(to))return;
 await chrome.tabs.update(tabId,{url:riskWarningUrl(reason,from,to,verdict.score,verdict.reasons)}).catch(()=>{});
}
async function redirectEnabled(from){
 const s=await chrome.storage.sync.get({adBlockEnabled:true,redirectGuardEnabled:true,pausedSites:[]});
 return s.adBlockEnabled&&s.redirectGuardEnabled&&!s.pausedSites.includes(registrable(new URL(from).hostname));
}
async function noteRedirectHop(tabId,to){
 const key="sm_redirect_hops:"+tabId,now=Date.now();
 const old=(await chrome.storage.session.get(key))[key]||[];
 const next=old.filter(x=>now-x.t<5000);
 const site=registrable(new URL(to).hostname);
 if(!next.length||next[next.length-1].site!==site)next.push({site,t:now});
 await chrome.storage.session.set({[key]:next});return new Set(next.map(x=>x.site)).size;
}
async function isAllowedRiskOnce(url){
 const key="sm_allowed_once",map=(await chrome.storage.session.get(key))[key]||{};
 const host=new URL(url).hostname,until=map[host]||0;
 return until>Date.now();
}
chrome.webNavigation.onBeforeNavigate.addListener(async d=>{
 if(d.frameId!==0||!/^https?:/i.test(d.url))return;
 const key="sm_child:"+d.tabId,stored=await chrome.storage.session.get(key),child=stored[key];
 if(!child||Date.now()-child.t>10000)return;
 try{
  const site=registrable(new URL(d.url).hostname);
  if(child.lastSite&&site!==child.lastSite&&site!==child.sourceSite)child.bounces=(child.bounces||0)+1;
  child.lastSite=site;await chrome.storage.session.set({[key]:child});
  if(!await redirectEnabled(child.src)||await isAllowedRiskOnce(d.url))return;
  const v=scoreNavigation(child.src,d.url,"popup",child.bounces>=2?4:0);
  if(child.bounces>=2&&site!==child.sourceSite){
   v.score=Math.max(v.score,60);
   v.reasons.push("The new tab bounced through multiple unrelated sites.");
  }
  if(v.score>=50){
   await chrome.storage.session.remove(key);
   await showRiskWarning(d.tabId,child.src,d.url,v,"popup");
  }
 }catch{}
});
chrome.webNavigation.onCreatedNavigationTarget.addListener(async d=>{
 try{
  const source=await chrome.tabs.get(d.sourceTabId).catch(()=>null),from=source?.url||"";
  if(!from||!await redirectEnabled(from)||await isAllowedRiskOnce(d.url))return;
  const sourceSite=registrable(new URL(from).hostname);
  const targetSite=registrable(new URL(d.url).hostname);
  await chrome.storage.session.set({["sm_child:"+d.tabId]:{src:from,sourceSite,lastSite:targetSite,bounces:0,t:Date.now()}});
  const v=scoreNavigation(from,d.url,"popup");
  if(v.score>=50){await chrome.storage.session.remove("sm_child:"+d.tabId);await showRiskWarning(d.tabId,from,d.url,v,"popup");}
 }catch{}
});
chrome.webRequest.onBeforeRedirect.addListener(d=>{
 if(d.tabId<0||d.type!=="main_frame"||!/^https?:/i.test(d.redirectUrl))return;
 (async()=>{
  try{
   if(d.url.startsWith(chrome.runtime.getURL(""))||!await redirectEnabled(d.url)||await isAllowedRiskOnce(d.redirectUrl))return;
   const hops=await noteRedirectHop(d.tabId,d.redirectUrl);
   const v=scoreNavigation(d.url,d.redirectUrl,"server",hops);
   if(v.score>=50)await showRiskWarning(d.tabId,d.url,d.redirectUrl,v);
  }catch{}
 })();
},{urls:["<all_urls>"],types:["main_frame"]});
chrome.webNavigation.onCommitted.addListener(async d=>{
 if(d.frameId!==0||!/^https?:/i.test(d.url))return;
 const key="sm_last_committed:"+d.tabId;
 const store=await chrome.storage.session.get(key),prev=store[key]||"";
 await chrome.storage.session.set({[key]:d.url});
 if(!(d.transitionQualifiers||[]).includes("client_redirect")||!prev||await isAllowedRiskOnce(d.url)||!await redirectEnabled(prev))return;
 const hops=await noteRedirectHop(d.tabId,d.url),v=scoreNavigation(prev,d.url,"client",hops);
 if(v.score>=50)await showRiskWarning(d.tabId,prev,d.url,v);
});

// Messages from the isolated-world ClickFix detector.
chrome.runtime.onMessage.addListener((message,sender,sendResponse)=>{
 if(message?.type!=="SMOOTHMOTION_SECURITY_ALERT")return;
 (async()=>{
  const url=sender.url||sender.tab?.url||"";
  if(!/^https?:/i.test(url))return {ok:false};
  const settings=await chrome.storage.sync.get({adBlockEnabled:true,scamProtectionEnabled:true,pausedSites:[]});
  if(!settings.adBlockEnabled||!settings.scamProtectionEnabled||settings.pausedSites.includes(registrable(new URL(url).hostname)))return {ok:false};
  const host=new URL(url).hostname.toLowerCase();
  if(["challenges.cloudflare.com","hcaptcha.com","www.google.com","www.recaptcha.net","arkoselabs.com","funcaptcha.com"].some(d=>host===d||host.endsWith("."+d)))return {ok:false};
  const kind=message.kind==="clickfix"?"clickfix":"fake-captcha";
  const {scamsBlocked=0}=await chrome.storage.local.get({scamsBlocked:0});
  await chrome.storage.local.set({scamsBlocked:scamsBlocked+1});
  const target=message.url&&/^https?:/i.test(message.url)?message.url:url;
  if(sender.tab?.id!=null)await chrome.tabs.update(sender.tab.id,{url:riskWarningUrl(kind,url,target,100,[kind==="clickfix"?"The page attempted to copy a suspicious command after presenting a fake verification prompt.":"The page requested notification permission while displaying fake human-verification instructions."])}).catch(()=>{});
  return {ok:true};
 })().then(sendResponse).catch(e=>sendResponse({error:String(e)}));
 return true;
});

chrome.runtime.onMessage.addListener((message,sender,sendResponse)=>{
 if(message?.type==="SMOOTHMOTION_ALLOW_RISK_ONCE"||message?.type==="SMOOTHMOTION_CLOSE_WARNING_TAB"){
  (async()=>{
   if(!sender.url?.startsWith(WARNING_URL))return {ok:false};
   if(message.type==="SMOOTHMOTION_CLOSE_WARNING_TAB"){
    if(sender.tab?.id!=null)await chrome.tabs.remove(sender.tab.id).catch(()=>{});
    return {ok:true};
   }
   let target;try{target=new URL(String(message.url||""));}catch{return {ok:false};}
   if(!["http:","https:"].includes(target.protocol))return {ok:false};
   const key="sm_allowed_once",map=(await chrome.storage.session.get(key))[key]||{};
   map[target.hostname]=Date.now()+10*60*1000;
   await chrome.storage.session.set({[key]:map});
   return {ok:true};
  })().then(sendResponse).catch(e=>sendResponse({error:String(e)}));
  return true;
 }
});
