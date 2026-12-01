/* =========================================================
   Core Engine — 共用設定、密碼鎖、雲端同步、彈窗、Numpad、Sidebar
   ========================================================= */
const STORAGE_KEY = "BUDGET_APP_DATA_V26";
const WEALTH_STORAGE_KEY = "BUDGET_APP_WEALTH_V26";
const SETTINGS_KEY = "BUDGET_APP_SETTINGS_V26";
const MONTH_KEY = "BUDGET_APP_LAST_MONTH";
const YEAR_KEY = "BUDGET_APP_DISPLAY_YEAR";
const GOOGLE_APP_URL = "https://script.google.com/macros/s/AKfycby8_bLD29oczYtV8stJbLNTnaZ3KvTh10KW34N4CkP_HW_NtflZAUWukvGeft2VSDjZJw/exec";
const SECRET_PIN = "2633";
const LOCK_TIMEOUT_MS = 10 * 60 * 1000;

const monthNames = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const defaultIncome = [{ name: "🏢 Gov 人工", amount: "" }, { name: "🐎 馬會人工", amount: "" }];
const defaultVariableExpenses = [{ name: "💳 卡數", amount: "" }, { name: "🐷 草錢", amount: "" }];
const defaultFixedExpenses = [
    { name: "🐷 LD 草錢", amount: "3000" }, { name: "🐷 保險草錢", amount: "2000" },
    { name: "🏠 18C 供樓", amount: "6000" }, { name: "🎓 Grand loan", amount: "1856" },
    { name: "👵 家用", amount: "" }, { name: "👵 18C 家用", amount: "" },
    { name: "💆 Facial", amount: "1400" }, { name: "👁️ Lash", amount: "468" },
    { name: "📱 電話費", amount: "149" }, { name: "🚌 搭車", amount: "1500" },
    { name: "🔄 Subscription", amount: "208.06" }
];
const defaultCategories = [
    { id: 'cat_1', emoji: "🍔", name: "食", keywords: "燒肉,壽司,壽喜燒,飯,外賣,餐,牛,肉,刺身,食,keeta,foodpanda,lunch,dinner,breakfast" },
    { id: 'cat_2', emoji: "🥤", name: "飲", keywords: "啡,americano,latte,茶,tea,飲,水,coffee" },
    { id: 'cat_3', emoji: "🛍️", name: "Shopping", keywords: "chiikawa,護膚,化妝,衫,褲,鞋,買,shopping,pdd,tb" },
    { id: 'cat_4', emoji: "🚗", name: "Transport", keywords: "車,油,的士,uber,巴士,地鐵,octopus,八達通" },
    { id: 'cat_5', emoji: "🧘‍♀️", name: "Lifestyle", keywords: "pilates,facial,lash,美容,做gym,blute" },
    { id: 'cat_6', emoji: "🐱", name: "Meow", keywords: "罐,貓砂,貓,主子,汪,喵,cat" },
    { id: 'cat_7', emoji: "✈️", name: "旅行", keywords: "機票,旅行,酒店" }
];
const chartColors = ['#8C6A50', '#5E7865', '#B86B3B', '#937E6E', '#A84444', '#695343', '#C4A484', '#7C8C7E'];

const now = new Date();
let realCurrentYear = now.getFullYear();
let realCurrentMonth = now.getMonth() + 1;
let defaultYear = realCurrentYear;
let defaultMonth = realCurrentMonth;
let displayYear = defaultYear;
let currentMonth = defaultMonth;
let wlAsAtYear = defaultYear;
let wlAsAtMonth = defaultMonth;

let appData = {
    settings: {}, years: {}, wishlist: [], projects: [], vaults: [],
    cards: ['Everymiles 8909', 'VS 5248', 'Citi Plus 0283 🤍', 'Citi Octopus 8810 🚗', 'BOC 0015 🔸', 'SC Asia Miles 6579 ✈️', 'HSB Enjoy Card 8401 🛒', 'Mox Credit'],
    cardAliases: { 'Everymiles 8909': 'em', 'VS 5248': 'vs', 'Citi Plus 0283 🤍': 'plus', 'Citi Octopus 8810 🚗': '8810', 'BOC 0015 🔸': 'boc', 'SC Asia Miles 6579 ✈️': 'sc', 'HSB Enjoy Card 8401 🛒': 'enjoy', 'Mox Credit': 'mox' },
    defaultCard: 'Everymiles 8909', ledger: [], cardBalances: {}, cardPaid: {}, deficitChecked: {}
};
let wealthData = { years: {}, baseWealth: "", asAtMonth: defaultMonth, asAtYear: defaultYear };
let progressSettings = { warning: 80, danger: 100 };
let historyStack = [];
let syncTimeout = null;
let promptCallback = null, confirmCallback = null;

// ================= 基礎 Helper =================
function escapeHTML(str) {
    if (typeof str !== 'string') return str;
    return str.replace(/[&<>'"]/g, t => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;' }[t] || t));
}
function generateId() { return 'id_' + Date.now() + '_' + Math.random().toString(36).substr(2, 5); }
function formatNumberWithComma(num) { let v = parseFloat(num); return isNaN(v) ? "" : v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }
function formatMoney(num) { let v = parseFloat(num); return isNaN(v) ? "$0.00" : "$" + v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }
function formatDateStr(iso) { if (!iso) return ""; let p = iso.split('-'); return p.length !== 3 ? iso : parseInt(p[2], 10) + ' ' + monthNames[parseInt(p[1], 10) - 1]; }
function formatHistoryDate(iso) { if (!iso) return ""; let d = new Date(iso); return isNaN(d) ? iso : `${String(d.getDate()).padStart(2, '0')} ${monthNames[d.getMonth()]} ${d.getFullYear()}`; }
function formatDiff(diff) { if (Math.abs(diff) < 0.01) return ""; return diff > 0 ? ` (+${formatNumberWithComma(diff)})` : ` (-${formatNumberWithComma(Math.abs(diff))})`; }

function getValidNumber(str, errId = null) {
    if (!str || str.toString().trim() === "") { if (errId && document.getElementById(errId)) document.getElementById(errId).style.display = 'none'; return 0; }
    let cleaned = str.toString().replace(/,/g, '').replace(/\s+/g, '');
    let result = NaN;
    if (/^[0-9+\-*/.()]+$/.test(cleaned)) {
        try { result = new Function(`return ${cleaned}`)(); } catch (e) { result = NaN; }
    }
    if (isNaN(result) || !isFinite(result)) {
        if (errId && document.getElementById(errId)) {
            let el = document.getElementById(errId);
            el.innerText = '⚠️ 請輸入有效數字或算式'; el.style.display = 'block';
        }
        return null;
    }
    if (errId && document.getElementById(errId)) document.getElementById(errId).style.display = 'none';
    return result;
}
function parseCalculatedValue(str) { let r = getValidNumber(str); return r === null ? 0 : r; }
window.evalMathInput = function(el) { if (!el || !el.value) return; let v = getValidNumber(el.value); if (v !== null && isFinite(v)) el.value = formatNumberWithComma(v); };

function showToast(msg) {
    let el = document.getElementById('appToast');
    if (!el) { el = document.createElement('div'); el.id = 'appToast'; el.className = 'toast-msg'; document.body.appendChild(el); }
    el.innerText = msg;
    el.classList.add('show');
    if (window.toastTimer) clearTimeout(window.toastTimer);
    window.toastTimer = setTimeout(() => el.classList.remove('show'), 2000);
}

function getActiveScrollContainer(el) {
    if (el && el.closest('.modal-scroll-area')) return el.closest('.modal-scroll-area');
    let main = Array.from(document.querySelectorAll('.main-content')).find(v => window.getComputedStyle(v).display !== 'none');
    return main || document.querySelector('.inv-page-content.active');
}

// ================= 共用資料讀寫與雲端同步 =================
function initYear(y) {
    if (!appData.years[y]) appData.years[y] = {};
    if (!wealthData.years[y]) wealthData.years[y] = { months: {} };
    let minKeepAbs = (appData.settings && appData.settings.activeYear && appData.settings.activeMonth)
        ? (appData.settings.activeYear * 12 + appData.settings.activeMonth) - 1 : 0;

    for (let m = 1; m <= 12; m++) {
        if (minKeepAbs > 0 && (parseInt(y) * 12 + m) < minKeepAbs) continue;
        if (!appData.years[y][m]) {
            let tpl = appData.customTemplate || { income: defaultIncome, variable: defaultVariableExpenses, fixed: defaultFixedExpenses };
            appData.years[y][m] = {
                income: JSON.parse(JSON.stringify(tpl.income)).map(i => ({ ...i, id: generateId() })),
                variable: JSON.parse(JSON.stringify(tpl.variable)).map(i => ({ ...i, id: generateId() })),
                fixed: JSON.parse(JSON.stringify(tpl.fixed)).map(i => ({ ...i, id: generateId() }))
            };
        } else {
            if (!appData.years[y][m].income) appData.years[y][m].income = [];
            if (!appData.years[y][m].variable) appData.years[y][m].variable = [];
            if (!appData.years[y][m].fixed) appData.years[y][m].fixed = [];
            if (!appData.years[y][m].variable.find(i => i.name === "💳 卡數")) {
                appData.years[y][m].variable.unshift({ id: generateId(), name: "💳 卡數", amount: "" });
            }
        }
        if (!wealthData.years[y].months[m]) {
            let isCur = (parseInt(y) === realCurrentYear && m === realCurrentMonth);
            wealthData.years[y].months[m] = { isCounted: !isCur, isNormalCounted: !isCur, isLdCounted: !isCur, normalSaving: "", isNormalCopied: false, ldSaving: "", isLdCopied: false, adjustments: [], isPaid: false };
        } else {
            if (wealthData.years[y].months[m].isNormalCounted === undefined) wealthData.years[y].months[m].isNormalCounted = wealthData.years[y].months[m].isCounted;
            if (wealthData.years[y].months[m].isLdCounted === undefined) wealthData.years[y].months[m].isLdCounted = wealthData.years[y].months[m].isCounted;
        }
    }
}

function loadCoreData() {
    try { let s = localStorage.getItem(STORAGE_KEY); if (s) appData = JSON.parse(s); } catch (e) {}
    try { let w = localStorage.getItem(WEALTH_STORAGE_KEY); if (w) wealthData = JSON.parse(w); } catch (e) {}
    try { let st = localStorage.getItem(SETTINGS_KEY); if (st) progressSettings = JSON.parse(st); } catch (e) {}

    if (!appData.settings) appData.settings = {};
    if (!appData.years) appData.years = {};
    if (!appData.cardPaid) appData.cardPaid = {};
    if (!appData.vaults) appData.vaults = [];
    if (!appData.projects) appData.projects = [];
    if (!appData.wishlist) appData.wishlist = [];
    if (!wealthData.years) wealthData.years = {};

    let targetRealM = realCurrentMonth === 12 ? 1 : realCurrentMonth + 1;
    let targetRealY = realCurrentMonth === 12 ? realCurrentYear + 1 : realCurrentYear;
    let realAbs = targetRealY * 12 + targetRealM;
    let savedAbs = appData.settings.activeYear ? (appData.settings.activeYear * 12 + appData.settings.activeMonth) : 0;
    if (realAbs > savedAbs) { appData.settings.activeYear = targetRealY; appData.settings.activeMonth = targetRealM; }

    defaultYear = appData.settings.activeYear;
    defaultMonth = appData.settings.activeMonth;
    displayYear = defaultYear; currentMonth = defaultMonth;
    wlAsAtYear = defaultYear; wlAsAtMonth = defaultMonth;
    wealthData.asAtYear = defaultYear; wealthData.asAtMonth = defaultMonth;
    initYear(displayYear); initYear(displayYear + 1);
}

function saveToStorage() {
    appData.lastModified = Date.now();
    wealthData.lastModified = Date.now();
    localStorage.setItem(STORAGE_KEY, JSON.stringify(appData));
    localStorage.setItem(WEALTH_STORAGE_KEY, JSON.stringify(wealthData));
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(progressSettings));
    localStorage.setItem(YEAR_KEY, displayYear);
    localStorage.setItem(MONTH_KEY, currentMonth);
    triggerSync();
}

function takeSnapshot() { historyStack.push(JSON.stringify({ appData, wealthData })); if (historyStack.length > 5) historyStack.shift(); }
window.undoAction = function() {
    if (historyStack.length === 0) return customAlert("冇得再返轉頭喇！");
    let snap = JSON.parse(historyStack.pop());
    appData = snap.appData; wealthData = snap.wealthData;
    saveToStorage();
    if (typeof window.onPageRender === 'function') window.onPageRender();
    closeModal(); showToast('↩️ 成功還原');
};

function showSyncStatus(state) {
    let el = document.getElementById('syncStatus'); if (!el) return;
    el.style.display = 'flex';
    let icon = document.getElementById('syncIcon');
    if (state === 'syncing') { icon.innerText = '☁️'; icon.className = 'sync-pulse'; }
    else if (state === 'success') { icon.innerText = '✅'; icon.className = ''; setTimeout(() => { el.style.display = 'none'; }, 1800); }
    else if (state === 'error') { icon.innerText = '❌'; icon.className = ''; setTimeout(() => { el.style.display = 'none'; }, 2800); }
}

function triggerSync() { clearTimeout(syncTimeout); syncTimeout = setTimeout(() => syncToGoogleSheet(), 2000); }

async function syncToGoogleSheet() {
    showSyncStatus('syncing');
    try {
        let res = await fetch(GOOGLE_APP_URL, {
            method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' },
            body: JSON.stringify({ appData, wealthData, settings: progressSettings })
        });
        if (res.ok) showSyncStatus('success'); else throw new Error('Sync error');
    } catch (e) { showSyncStatus('error'); }
}

async function downloadFromCloud() {
    showSyncStatus('syncing');
    try {
        let res = await fetch(GOOGLE_APP_URL + "?t=" + Date.now(), { cache: "no-store" });
        if (res.ok) {
            let cloud = await res.json();
            let updated = false;
            if (cloud.budget && cloud.budget.appData) {
                let localT = appData.lastModified || 0;
                let cloudT = cloud.budget.appData.lastModified || 0;
                if (cloudT >= localT || localT === 0) {
                    appData = cloud.budget.appData;
                    wealthData = cloud.budget.wealthData || wealthData;
                    progressSettings = cloud.budget.settings || progressSettings;
                    updated = true;
                } else { triggerSync(); }
            }
            if (cloud.inventory && cloud.inventory.inventoryData) {
                localStorage.setItem('inventoryData', JSON.stringify(cloud.inventory.inventoryData));
                localStorage.setItem('locations', JSON.stringify(cloud.inventory.locations || []));
                localStorage.setItem('categories', JSON.stringify(cloud.inventory.categories || []));
                localStorage.setItem('adHocList', JSON.stringify(cloud.inventory.adHocList || []));
                updated = true;
            }
            if (updated) {
                localStorage.setItem(STORAGE_KEY, JSON.stringify(appData));
                localStorage.setItem(WEALTH_STORAGE_KEY, JSON.stringify(wealthData));
                localStorage.setItem(SETTINGS_KEY, JSON.stringify(progressSettings));
                initYear(displayYear); initYear(displayYear + 1);
                if (typeof window.onPageRender === 'function') window.onPageRender();
            }
            showSyncStatus('success');
        }
    } catch (e) { showSyncStatus('error'); }
}

// ================= 共用彈窗 & Sidebar =================
function showModal(html) {
    const m = document.getElementById('appModal'), c = document.getElementById('modalContent');
    c.innerHTML = `<button class="btn-close-x" onclick="closeModal()"><svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M1 1l12 12M13 1L1 13"/></svg></button>` + html;
    m.classList.add('show'); c.scrollTop = 0;
}
function closeModal() { document.getElementById('appModal').classList.remove('show'); }
function showAlertModal(html) {
    const m = document.getElementById('alertModal'), c = document.getElementById('alertContent');
    c.innerHTML = `<button class="btn-close-x" onclick="closeAlertModal()"><svg width="12" height="12" viewBox="0 0 14 14" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M1 1l12 12M13 1L1 13"/></svg></button>` + html;
    m.classList.add('show'); c.scrollTop = 0;
}
function closeAlertModal() { document.getElementById('alertModal').classList.remove('show'); }
function customAlert(msg) { showAlertModal(`<div style="font-size:15px; font-weight:700; color:var(--brick); margin-bottom:10px;">提示</div><div style="font-size:13px; color:var(--text-main); margin-bottom:18px; line-height:1.6;">${msg}</div><button class="modal-btn btn-earth-primary" style="margin:0;" onclick="closeAlertModal()">知道</button>`); }
function customConfirm(msg, onConfirm) { confirmCallback = onConfirm; showAlertModal(`<div style="font-size:15px; font-weight:700; color:var(--brick); margin-bottom:10px;">確認操作</div><div style="font-size:13px; color:var(--text-main); margin-bottom:18px; line-height:1.6;">${msg}</div><div class="modal-2x2-grid" style="margin-top:0;"><button class="modal-2x2-btn btn-earth-close" onclick="closeAlertModal()">取消</button><button class="modal-2x2-btn btn-earth-danger" onclick="closeAlertModal(); if(confirmCallback) confirmCallback();">確定</button></div>`); }
function customPrompt(title, defaultVal, callback) {
    promptCallback = callback;
    let def = (defaultVal === "" || defaultVal == 0) ? "" : formatNumberWithComma(parseCalculatedValue(defaultVal));
    showAlertModal(`<div style="font-size:14px; font-weight:700; color:var(--text-main); margin-bottom:14px;">${title}</div><input type="text" inputmode="decimal" id="customPromptInput" class="modal-input tabular" value="${def}" style="margin-bottom:18px; text-align:center;" placeholder="0" onfocus="this.select()" onblur="evalMathInput(this)"><div class="modal-2x2-grid" style="margin-top:0;"><button class="modal-2x2-btn btn-earth-close" onclick="closeAlertModal()">取消</button><button class="modal-2x2-btn btn-earth-primary" onclick="execCustomPrompt()">確定</button></div>`);
    setTimeout(() => { let i = document.getElementById('customPromptInput'); if (i) { i.focus(); i.select(); } }, 80);
}
function execCustomPrompt() { let v = document.getElementById('customPromptInput').value; closeAlertModal(); if (promptCallback) promptCallback(v); }
function toggleModalCheckboxes(sel, state) { document.querySelectorAll(sel).forEach(cb => { if (!cb.disabled) cb.checked = state; }); }

window.openSidebar = function() { document.getElementById('sidebarModal').classList.add('show'); };
window.closeSidebar = function() { document.getElementById('sidebarModal').classList.remove('show'); };
window.navigateToPage = function(url) {
    closeSidebar();
    document.body.classList.add('page-fade-out');
    setTimeout(() => { window.location.href = url; }, 160);
};

// ================= 密碼鎖 & 注入共用 UI =================
let authCurrentInput = "";
function updateAuthDots(isErr = false) {
    document.querySelectorAll('.auth-dot').forEach((d, i) => {
        d.className = 'auth-dot';
        if (i < authCurrentInput.length) d.classList.add('filled');
        if (isErr) d.classList.add('error');
    });
}
window.authPress = function(num) {
    if (authCurrentInput.length < 4) {
        authCurrentInput += num; updateAuthDots();
        if (authCurrentInput.length === 4) setTimeout(checkAuthPin, 140);
    }
};
window.authDel = function() { if (authCurrentInput.length > 0) { authCurrentInput = authCurrentInput.slice(0, -1); updateAuthDots(); } };
function checkAuthPin() {
    if (authCurrentInput === SECRET_PIN) {
        let s = document.getElementById('authScreen'); s.style.opacity = '0';
        setTimeout(() => {
            s.style.display = 'none';
            document.getElementById('app').style.display = 'flex';
            localStorage.setItem('appAuthToken', Date.now());
            downloadFromCloud();
        }, 250);
    } else {
        updateAuthDots(true);
        let c = document.getElementById('authDots'); c.classList.add('shake-animation');
        setTimeout(() => { c.classList.remove('shake-animation'); authCurrentInput = ""; updateAuthDots(); }, 380);
    }
}
function lockApp() {
    authCurrentInput = ""; updateAuthDots();
    document.getElementById('authScreen').style.display = 'flex';
    document.getElementById('authScreen').style.opacity = '1';
    document.getElementById('app').style.display = 'none';
    localStorage.removeItem('appAuthToken');
}

// ================= 自動注入 Auth / Sidebar / Modal / Numpad =================
function initCoreShell(activePage) {
    const shell = document.createElement('div');
    shell.innerHTML = `
    <div id="authScreen">
        <div class="auth-title">Passcode</div>
        <div class="auth-dots-container" id="authDots"><div class="auth-dot"></div><div class="auth-dot"></div><div class="auth-dot"></div><div class="auth-dot"></div></div>
        <div class="auth-numpad">
            <button class="auth-key" onclick="authPress('1')">1</button><button class="auth-key" onclick="authPress('2')">2</button><button class="auth-key" onclick="authPress('3')">3</button>
            <button class="auth-key" onclick="authPress('4')">4</button><button class="auth-key" onclick="authPress('5')">5</button><button class="auth-key" onclick="authPress('6')">6</button>
            <button class="auth-key" onclick="authPress('7')">7</button><button class="auth-key" onclick="authPress('8')">8</button><button class="auth-key" onclick="authPress('9')">9</button>
            <div class="auth-key empty"></div><button class="auth-key" onclick="authPress('0')">0</button><button class="auth-key" onclick="authDel()" style="font-size:20px; color:var(--text-muted);">⌫</button>
        </div>
    </div>
    <div id="sidebarModal" class="sidebar-overlay" onclick="closeSidebar()">
        <div class="sidebar-menu" onclick="event.stopPropagation()">
            <div class="sidebar-brand">Index</div>
            <div class="sidebar-item ${activePage==='budget'?'active-page':''}" onclick="navigateToPage('index.html')">日常記帳 · Budget</div>
            <div class="sidebar-item ${activePage==='property'?'active-page':''}" onclick="navigateToPage('property.html')">18C 物業 · Household</div>
            <div class="sidebar-item ${activePage==='inventory'?'active-page':''}" onclick="navigateToPage('inventory.html')">存貨管家 · Inventory</div>
            <div class="sidebar-item ${activePage==='packing'?'active-page':''}" onclick="navigateToPage('packing.html')">執喼清單 · Packing</div>
        </div>
    </div>
    <div id="syncStatus"><span id="syncIcon" class="sync-pulse">☁️</span></div>
    <div id="appModal" class="modal-overlay"><div class="modal-card" id="modalContent"></div></div>
    <div id="alertModal" class="modal-overlay"><div class="modal-card mini-modal" id="alertContent" style="justify-content:center; text-align:center;"></div></div>
    <div id="customNumpad">
        <div style="width:100%; height:18px; display:flex; justify-content:center; align-items:center;"><div style="width:36px; height:4px; background:var(--border); border-radius:2px;"></div></div>
        <div class="numpad-display-area">
            <div class="numpad-top-title" id="numpadTitle">輸入金額</div>
            <button id="npRevertBtn" class="emoji-btn" style="position:absolute; top:-20px; right:8px; font-size:14px; display:none;" onclick="npRevert()">↩️</button>
            <div class="numpad-result tabular" id="numpadLiveVal">0</div>
        </div>
        <div class="np-grid-new">
            <button class="np-btn-new np-btn-action" onclick="npClear()">AC</button><button class="np-btn-new np-btn-action" onclick="npPress('/')">÷</button><button class="np-btn-new np-btn-action" onclick="npPress('*')">×</button><button class="np-btn-new np-btn-action" onclick="npDel()">⌫</button>
            <button class="np-btn-new" onclick="npPress('7')">7</button><button class="np-btn-new" onclick="npPress('8')">8</button><button class="np-btn-new" onclick="npPress('9')">9</button><button class="np-btn-new np-btn-action" onclick="npPress('-')">−</button>
            <button class="np-btn-new" onclick="npPress('4')">4</button><button class="np-btn-new" onclick="npPress('5')">5</button><button class="np-btn-new" onclick="npPress('6')">6</button><button class="np-btn-new np-btn-action" onclick="npPress('+')">+</button>
            <button class="np-btn-new" onclick="npPress('1')">1</button><button class="np-btn-new" onclick="npPress('2')">2</button><button class="np-btn-new" onclick="npPress('3')">3</button><button class="np-btn-new np-btn-confirm" onclick="npConfirm()">↵</button>
            <button class="np-btn-new" onclick="npPress('0')">0</button><button class="np-btn-new" onclick="npPress('00')" style="font-size:16px;">00</button><button class="np-btn-new" onclick="npPress('.')">.</button>
        </div>
    </div>`;
    document.body.appendChild(shell);

    const lastAuth = localStorage.getItem('appAuthToken');
    if (lastAuth && (Date.now() - parseInt(lastAuth) < LOCK_TIMEOUT_MS)) {
        document.getElementById('authScreen').style.display = 'none';
        document.getElementById('app').style.display = 'flex';
        downloadFromCloud();
    }
}

// ================= Numpad 引擎 =================
let npActiveInput = null, npCurrentVal = "", npOriginalVal = "", npIsFirstKey = true;
function isAmountField(el) {
    return el.tagName === 'INPUT' && !el.hasAttribute('readonly') &&
        (el.id === 'gsbAmt' || el.id === 'baseWealthInput' || el.id === 'totalLdInput' || el.id === 'ldTransferAmt' ||
         el.id.includes('ldgAmt') || el.id.includes('Proj') || el.id.includes('wlAmt') ||
         el.classList.contains('item-val-input') || el.id.includes('quickPropAmt') || el.classList.contains('prop-val-input'));
}
document.addEventListener('click', e => {
    if (isAmountField(e.target)) { e.target.setAttribute('inputmode', 'none'); openCustomNumpad(e.target); e.target.blur(); }
    else if (!e.target.closest('#customNumpad') && !e.target.classList.contains('btn-close-x')) {
        let np = document.getElementById('customNumpad');
        if (np && np.classList.contains('show')) closeCustomNumpad();
    }
}, true);

function openCustomNumpad(el) {
    npActiveInput = el;
    npCurrentVal = el.value.replace(/,/g, '');
    if (npCurrentVal === "0" || npCurrentVal === "0.00") npCurrentVal = "";
    npOriginalVal = npCurrentVal; npIsFirstKey = true;
    document.getElementById('npRevertBtn').style.display = npOriginalVal ? 'block' : 'none';
    updateNumpadDisplay();
    document.getElementById('customNumpad').classList.add('show');
}
function closeCustomNumpad() {
    if (npActiveInput && npCurrentVal !== undefined) {
        try {
            let v = Function('"use strict";return (' + (npCurrentVal || '0') + ')')();
            npActiveInput.value = formatNumberWithComma(v);
            npActiveInput.dispatchEvent(new Event('change', { bubbles: true }));
        } catch (e) { npActiveInput.value = npCurrentVal; }
    }
    document.getElementById('customNumpad').classList.remove('show');
    npActiveInput = null;
}
window.npRevert = function() { npCurrentVal = npOriginalVal; npIsFirstKey = true; updateNumpadDisplay(); };
window.npPress = function(v) { if (npIsFirstKey) { npCurrentVal = /[+\-*/]/.test(v) ? npCurrentVal + v : v; npIsFirstKey = false; } else { npCurrentVal += v; } updateNumpadDisplay(); };
window.npDel = function() { npIsFirstKey = false; npCurrentVal = npCurrentVal.slice(0, -1); updateNumpadDisplay(); };
window.npClear = function() { npCurrentVal = ""; updateNumpadDisplay(); };
window.npConfirm = function() { let isGSB = (npActiveInput && npActiveInput.id === 'gsbAmt'); closeCustomNumpad(); if (isGSB && typeof execGlobalSetBalance === 'function') setTimeout(execGlobalSetBalance, 50); };
function updateNumpadDisplay() {
    let el = document.getElementById('numpadLiveVal'); if (!el) return;
    let s = (npCurrentVal || "0").replace(/\d+(\.\d+)?/g, m => { let p = m.split('.'); p[0] = p[0].replace(/\B(?=(\d{3})+(?!\d))/g, ","); return p.join('.'); });
    el.innerText = s;
    if (npActiveInput) npActiveInput.value = npCurrentVal === "" ? "" : s;
}
