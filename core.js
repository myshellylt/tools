/* =========================================================
   Core Engine (原版大地色) — 4 頁共用
   ========================================================= */
const STORAGE_KEY = "BUDGET_APP_DATA_V26";
const WEALTH_STORAGE_KEY = "BUDGET_APP_WEALTH_V26";
const SETTINGS_KEY = "BUDGET_APP_SETTINGS_V26";
const MONTH_KEY = "BUDGET_APP_LAST_MONTH";
const YEAR_KEY = "BUDGET_APP_DISPLAY_YEAR";
const GOOGLE_APP_URL = "https://script.google.com/macros/s/AKfycby8_bLD29oczYtV8stJbLNTnaZ3KvTh10KW34N4CkP_HW_NtflZAUWukvGeft2VSDjZJw/exec";
const SECRET_PIN = "2633";
const LOCK_TIMEOUT_MS = 10 * 60 * 1000;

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
    { id: 'cat_4', emoji: "🚗", name: "Transport", keywords: "車,油,的士,uber,巴士,地鐵,octopus, 八達通" },
    { id: 'cat_5', emoji: "🧘‍♀️", name: "Lifestyle", keywords: "pilates,facial,lash,美容,做gym,blute" },
    { id: 'cat_6', emoji: "🐱", name: "Meow", keywords: "罐,貓砂,貓,主子,汪,喵,cat" },
    { id: 'cat_7', emoji: "✈️", name: "旅行", keywords: "機票,旅行,酒店" }
];
const chartColors = ['#E58A4F', '#F0C967', '#6B8E75', '#A3968E', '#C94A4A', '#527A5D', '#D07746', '#7A6A5E', '#A63F3F', '#E8C678'];
const monthNames = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

const now = new Date();
let realCurrentYear = now.getFullYear();
let realCurrentMonth = now.getMonth() + 1;
let defaultMonth = realCurrentMonth, defaultYear = realCurrentYear;
let displayYear = defaultYear, currentMonth = defaultMonth;
let wlAsAtMonth = defaultMonth, wlAsAtYear = defaultYear;

let appData = {
    settings: {}, years: {}, wishlist: [], projects: [], vaults: [],
    cards: ['Everymiles 8909', 'VS 5248', 'Citi Plus 0283 🤍', 'Citi Octopus 8810 🚗', 'BOC 0015 🔸', 'SC Asia Miles 6579 ✈️', 'HSB Enjoy Card 8401 🛒', 'Mox Credit'],
    cardAliases: {'Everymiles 8909': 'em', 'VS 5248': 'vs', 'Citi Plus 0283 🤍': 'plus', 'Citi Octopus 8810 🚗': '8810', 'BOC 0015 🔸': 'boc', 'SC Asia Miles 6579 ✈️': 'sc', 'HSB Enjoy Card 8401 🛒': 'enjoy', 'Mox Credit': 'mox'},
    defaultCard: 'Everymiles 8909', ledger: [], cardBalances: {}, cardPaid: {}, pendingItems: [], deficitChecked: {}
};
let wealthData = { years: {}, baseWealth: "", asAtMonth: defaultMonth, asAtYear: defaultYear };
let progressSettings = { warning: 80, danger: 100 };
let historyStack = [], syncTimeout = null, promptCallback = null, confirmCallback = null;

// ================= 跳頁 & Sidebar =================
window.openSidebar = function() { document.getElementById('sidebarModal').classList.add('show'); };
window.closeSidebar = function() { document.getElementById('sidebarModal').classList.remove('show'); };
window.switchApp = function(targetUrl) {
    closeSidebar();
    document.body.classList.add('page-fade-out');
    setTimeout(() => { window.location.href = targetUrl; }, 180);
};

// ================= Helper =================
function escapeHTML(str) {
    if (typeof str !== 'string') return str;
    return str.replace(/[&<>'"]/g, t => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;' }[t] || t));
}
function generateId() { return 'id_' + Date.now() + '_' + Math.random().toString(36).substr(2, 5); }
function formatNumberWithComma(num) { let v = parseFloat(num); return isNaN(v) ? "" : v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }
function formatMoney(num) { let v = parseFloat(num); return isNaN(v) ? "$0.00" : "$" + v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }
function formatMY(m, y) { return `${monthNames[m-1]} ${y}`; }
function smartMY(m, y) { return y === realCurrentYear ? monthNames[m-1] : `${monthNames[m-1]} ${y}`; }
function smartRange(m1, y1, m2, y2) { let s1 = smartMY(m1, y1), s2 = smartMY(m2, y2); return (m1 === m2 && y1 === y2) ? s1 : `${s1} to ${s2}`; }
function formatDiff(diff) { if (Math.abs(diff) < 0.01) return ""; return diff > 0 ? ` (+${formatNumberWithComma(diff)})` : ` (-${formatNumberWithComma(Math.abs(diff))})`; }
function formatHistoryDate(iso) { if (!iso) return ""; let d = new Date(iso); return isNaN(d) ? iso : `${String(d.getDate()).padStart(2, '0')} ${monthNames[d.getMonth()]} ${d.getFullYear()}`; }
function formatDateStr(iso) { if (!iso) return ""; let p = iso.split('-'); return p.length !== 3 ? iso : parseInt(p[2], 10) + ' ' + monthNames[parseInt(p[1], 10)-1]; }
function calcWlPerMonthAmt(amt, mode, inst) { let r = parseCalculatedValue(amt), p = parseInt(inst) || 1; return mode === 'total' ? r / p : r; }
function curData() { if (!appData.years[displayYear]) initYear(displayYear); return appData.years[displayYear][currentMonth]; }

function getValidNumber(str, errorContainerId = null) {
    if (!str || str.toString().trim() === "") { if (errorContainerId && document.getElementById(errorContainerId)) document.getElementById(errorContainerId).style.display = 'none'; return 0; }
    let cleaned = str.toString().replace(/,/g, '').replace(/\s+/g, '');
    let result = NaN;
    if (/^[0-9+\-*/.()]+$/.test(cleaned)) { try { result = new Function(`return ${cleaned}`)(); } catch (e) { result = NaN; } }
    if (isNaN(result) || !isFinite(result)) {
        if (errorContainerId && document.getElementById(errorContainerId)) {
            let el = document.getElementById(errorContainerId);
            el.innerText = '⚠️ 請輸入有效數字或算式 (例如 150+50)'; el.style.display = 'block';
        }
        return null;
    }
    if (errorContainerId && document.getElementById(errorContainerId)) document.getElementById(errorContainerId).style.display = 'none';
    return result;
}
function parseCalculatedValue(str) { let r = getValidNumber(str); return r === null ? 0 : r; }
window.evalMathInput = function(el) { if (!el || !el.value) return; let v = getValidNumber(el.value); if (v !== null && isFinite(v)) el.value = formatNumberWithComma(v); };

function showToast(msg) {
    let el = document.getElementById('appToast');
    if (!el) { el = document.createElement('div'); el.id = 'appToast'; el.className = 'toast-msg'; document.body.appendChild(el); }
    let bg = '#fffdf9', border = '#ebdccb', color = '#5a4b41';
    if (msg.includes('✅') || msg.includes('🎉') || msg.includes('✨') || msg.includes('🟢')) { bg = '#e8f0ea'; border = '#6B8E75'; color = '#527a5d'; }
    else if (msg.includes('🗑️') || msg.includes('💣') || msg.includes('🚨') || msg.includes('❌')) { bg = '#fcf0f0'; border = '#f2c8c8'; color = '#c94a4a'; }
    else if (msg.includes('⚠️') || msg.includes('🛍️') || msg.includes('⚡') || msg.includes('🏦')) { bg = '#fffdf4'; border = '#f3dcb3'; color = '#d07746'; }
    if (msg.includes('🗑️') || msg.includes('🚨') || msg.includes('💣')) { el.style.animation = 'none'; void el.offsetWidth; el.style.animation = 'toastShake 0.3s ease-in-out'; }
    else el.style.animation = 'none';
    el.style.background = bg; el.style.borderColor = border; el.style.color = color;
    el.innerText = msg; el.classList.add('show');
    if (window.toastTimer) clearTimeout(window.toastTimer);
    window.toastTimer = setTimeout(() => el.classList.remove('show'), 2000);
}

function getActiveScrollContainer(el) {
    if (el && el.closest('.modal-scroll-area')) return el.closest('.modal-scroll-area');
    let main = Array.from(document.querySelectorAll('.main-content')).find(v => window.getComputedStyle(v).display !== 'none');
    return main || document.querySelector('.inv-page-content.active');
}

// ================= 資料初始化 & 讀寫 =================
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
                income: JSON.parse(JSON.stringify(tpl.income)).map(i => ({...i, id: generateId()})),
                variable: JSON.parse(JSON.stringify(tpl.variable)).map(i => ({...i, id: generateId()})),
                fixed: JSON.parse(JSON.stringify(tpl.fixed)).map(i => ({...i, id: generateId()}))
            };
        } else {
            if (!appData.years[y][m].income) appData.years[y][m].income = [];
            if (!appData.years[y][m].variable) appData.years[y][m].variable = [];
            if (!appData.years[y][m].fixed) appData.years[y][m].fixed = [];
            if (!appData.years[y][m].variable.find(i => i.name === "💳 卡數")) appData.years[y][m].variable.unshift({ id: generateId(), name: "💳 卡數", amount: "" });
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
    let s = localStorage.getItem(STORAGE_KEY), w = localStorage.getItem(WEALTH_STORAGE_KEY), st = localStorage.getItem(SETTINGS_KEY);
    if (s) { try { appData = JSON.parse(s); } catch(e) {} }
    if (w) { try { wealthData = JSON.parse(w); } catch(e) {} }
    if (st) { try { progressSettings = JSON.parse(st); } catch(e) {} }
    if (!appData.years) appData.years = {};
    if (!appData.settings) appData.settings = {};
    if (!appData.cardPaid) appData.cardPaid = {};
    if (!appData.cardAliases) appData.cardAliases = {};
    if (!appData.vaults) appData.vaults = [];
    if (!appData.projects) appData.projects = [];
    if (!appData.wishlist) appData.wishlist = [];
    if (!wealthData.years) wealthData.years = {};

    let targetRealM = realCurrentMonth === 12 ? 1 : realCurrentMonth + 1;
    let targetRealY = realCurrentMonth === 12 ? realCurrentYear + 1 : realCurrentYear;
    let realAbs = targetRealY * 12 + targetRealM;
    let savedAbs = appData.settings.activeYear ? (appData.settings.activeYear * 12 + appData.settings.activeMonth) : 0;
    if (realAbs > savedAbs) { appData.settings.activeYear = targetRealY; appData.settings.activeMonth = targetRealM; }

    defaultYear = appData.settings.activeYear; defaultMonth = appData.settings.activeMonth;
    displayYear = defaultYear; currentMonth = defaultMonth;
    wlAsAtYear = defaultYear; wlAsAtMonth = defaultMonth;
    wealthData.asAtYear = defaultYear; wealthData.asAtMonth = defaultMonth;

    initYear(displayYear - 1); initYear(displayYear); initYear(displayYear + 1);
    if (wealthData.years[realCurrentYear] && wealthData.years[realCurrentYear].months[realCurrentMonth]) {
        wealthData.years[realCurrentYear].months[realCurrentMonth].isCounted = false;
    }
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

// ================= 彈窗系統 =================
function customAlert(msg) { showAlertModal(`<div style="font-size:16px; font-weight:800; color:#c94a4a; margin-bottom:12px;">⚠️ 提示</div><div style="font-size:14px; color:#5a4b41; margin-bottom:20px; line-height:1.5;">${msg}</div><button class="modal-btn btn-earth-primary" style="margin:0;" onclick="closeAlertModal()">知道</button>`); }
function customConfirm(msg, onConfirm) { confirmCallback = onConfirm; showAlertModal(`<div style="font-size:16px; font-weight:800; color:#c94a4a; margin-bottom:12px;">⚠️ 確認操作</div><div style="font-size:14px; color:#5a4b41; margin-bottom:20px;">${msg}</div><div class="modal-2x2-grid" style="margin-top:0;"><button class="modal-2x2-btn btn-earth-close" onclick="closeAlertModal()">取消</button><button class="modal-2x2-btn btn-earth-danger" onclick="closeAlertModal(); if(confirmCallback) confirmCallback();">確定</button></div>`); }
function customPrompt(title, defaultVal, callback) {
    promptCallback = callback;
    let def = (defaultVal === "" || defaultVal == 0) ? "" : formatNumberWithComma(parseCalculatedValue(defaultVal));
    showAlertModal(`<div style="font-size:14px; font-weight:800; color:#5a4b41; margin-bottom:16px;">${title}</div><input type="text" inputmode="decimal" id="customPromptInput" class="modal-input tabular" value="${def}" style="margin-bottom:20px; text-align:center; background:#fff;" placeholder="0" onfocus="this.select()" onblur="evalMathInput(this)"><div class="modal-2x2-grid" style="margin-top:0;"><button class="modal-2x2-btn btn-earth-close" onclick="closeAlertModal()">取消</button><button class="modal-2x2-btn btn-earth-primary" onclick="execCustomPrompt()">確定</button></div>`);
    setTimeout(() => { let i = document.getElementById('customPromptInput'); if (i) { i.focus(); i.select(); } }, 100);
}
function execCustomPrompt() { let v = document.getElementById('customPromptInput').value; closeAlertModal(); if (promptCallback) promptCallback(v); }
function showModal(html) {
    const m = document.getElementById('appModal'), c = document.getElementById('modalContent');
    c.innerHTML = `<button class="btn-close-x" onclick="closeModal()"><svg width="16" height="16" viewBox="0 0 14 14" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><path d="M1 1l12 12M13 1L1 13"/></svg></button>` + html;
    m.classList.add('show'); c.scrollTop = 0;
}
function closeModal() { document.getElementById('appModal').classList.remove('show'); }
function showAlertModal(html) {
    const m = document.getElementById('alertModal'), c = document.getElementById('alertContent');
    c.innerHTML = `<button class="btn-close-x" onclick="closeAlertModal()"><svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><path d="M1 1l12 12M13 1L1 13"/></svg></button>` + html;
    m.classList.add('show'); c.scrollTop = 0;
}
function closeAlertModal() { document.getElementById('alertModal').classList.remove('show'); }
function toggleModalCheckboxes(sel, state) { document.querySelectorAll(sel).forEach(cb => { if (!cb.disabled) cb.checked = state; }); }

// ================= Google Sheet 雙向同步 =================
function showSyncStatus(state) {
    let el = document.getElementById('syncStatus'); if (!el) return;
    el.style.display = 'flex';
    let icon = document.getElementById('syncIcon');
    if (state === 'syncing') { icon.innerText = '☁️'; icon.className = 'sync-pulse'; }
    else if (state === 'success') { icon.innerText = '✅'; icon.className = ''; setTimeout(() => { el.style.display = 'none'; }, 2000); }
    else if (state === 'error') { icon.innerText = '❌'; icon.className = ''; setTimeout(() => { el.style.display = 'none'; }, 3000); }
}
function triggerSync() { clearTimeout(syncTimeout); syncTimeout = setTimeout(() => syncToGoogleSheet(), 2000); }
async function syncToGoogleSheet() {
    showSyncStatus('syncing');
    try {
        let res = await fetch(GOOGLE_APP_URL, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ appData, wealthData, settings: progressSettings }) });
        if (res.ok) showSyncStatus('success'); else throw new Error('Network error');
    } catch (e) { showSyncStatus('error'); }
}
async function downloadFromCloud() {
    showSyncStatus('syncing');
    try {
        let res = await fetch(GOOGLE_APP_URL + "?t=" + Date.now(), { cache: "no-store" });
        if (res.ok) {
            let cloud = await res.json(), updated = false;
            if (cloud.budget && cloud.budget.appData) {
                let lt = appData.lastModified || 0, ct = cloud.budget.appData.lastModified || 0;
                if (ct >= lt || lt === 0) { appData = cloud.budget.appData; wealthData = cloud.budget.wealthData || wealthData; progressSettings = cloud.budget.settings || progressSettings; updated = true; }
                else triggerSync();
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
                initYear(displayYear - 1); initYear(displayYear); initYear(displayYear + 1);
                if (typeof window.onPageRender === 'function') window.onPageRender();
            }
            showSyncStatus('success');
        }
    } catch (e) { showSyncStatus('error'); }
}

// ================= 密碼鎖 =================
let authCurrentInput = "";
function updateAuthDots(isErr = false) {
    document.querySelectorAll('.auth-dot').forEach((d, i) => { d.className = 'auth-dot'; if (i < authCurrentInput.length) d.classList.add('filled'); if (isErr) d.classList.add('error'); });
}
window.authPress = function(num) {
    if (navigator.vibrate) navigator.vibrate(15);
    if (authCurrentInput.length < 4) { authCurrentInput += num; updateAuthDots(); if (authCurrentInput.length === 4) setTimeout(checkAuthPin, 150); }
};
window.authDel = function() { if (navigator.vibrate) navigator.vibrate(15); if (authCurrentInput.length > 0) { authCurrentInput = authCurrentInput.slice(0, -1); updateAuthDots(); } };
function checkAuthPin() {
    if (authCurrentInput === SECRET_PIN) {
        let s = document.getElementById('authScreen'); s.style.opacity = '0'; s.style.transform = 'translateY(-20px)';
        setTimeout(() => {
            s.style.display = 'none'; document.getElementById('app').style.display = 'flex';
            localStorage.setItem('appAuthToken', Date.now());
            if (typeof scrollToActivePills === 'function') scrollToActivePills();
            downloadFromCloud();
        }, 300);
    } else {
        if (navigator.vibrate) navigator.vibrate([50, 50, 50]);
        updateAuthDots(true);
        let c = document.getElementById('authDots'); c.classList.add('shake-animation');
        setTimeout(() => { c.classList.remove('shake-animation'); authCurrentInput = ""; updateAuthDots(); }, 400);
    }
}
function lockApp() {
    authCurrentInput = ""; updateAuthDots();
    let s = document.getElementById('authScreen'); s.style.display = 'flex'; document.getElementById('app').style.display = 'none';
    setTimeout(() => { s.style.opacity = '1'; s.style.transform = 'translateY(0)'; }, 10);
    localStorage.removeItem('appAuthToken');
}
function resetAuthTimer() { localStorage.setItem('appAuthToken', Date.now()); }
document.addEventListener('touchstart', resetAuthTimer, { passive: true });
document.addEventListener('click', resetAuthTimer, { passive: true });
document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
        const lastAuth = localStorage.getItem('appAuthToken');
        if (!lastAuth || (Date.now() - parseInt(lastAuth) > LOCK_TIMEOUT_MS)) lockApp();
        else resetAuthTimer();
    }
});

// ================= Numpad & Swipe 關閉 & Keyboard =================
let npActiveInput = null, npCurrentVal = "", npOriginalVal = "", npIsFirstKey = true;
function isAmountField(el) {
    return el.tagName === 'INPUT' && !el.hasAttribute('readonly') &&
        (el.id === 'gsbAmt' || el.id === 'baseWealthInput' || el.id === 'totalLdInput' || el.id === 'ldTransferAmt' ||
         el.id.includes('ldgAmt') || el.id.includes('Proj') || el.id.includes('wlAmt') ||
         el.classList.contains('item-val-input') || el.id.includes('quickPropAmt') || el.classList.contains('prop-val-input'));
}
document.addEventListener('touchstart', e => { if (isAmountField(e.target)) e.target.setAttribute('inputmode', 'none'); }, { passive: true });
function handleNumpadTrigger(e) {
    let el = e.target;
    if (isAmountField(el)) { el.setAttribute('inputmode', 'none'); openCustomNumpad(el); el.blur(); }
    else if (!el.closest('#customNumpad') && !el.classList.contains('btn-close-x') && !el.closest('#npRevertBtn')) {
        let np = document.getElementById('customNumpad');
        if (np && np.classList.contains('show')) closeCustomNumpad();
    }
}
document.addEventListener('click', handleNumpadTrigger, true);
document.addEventListener('focusin', handleNumpadTrigger, true);

function openCustomNumpad(inputEl) {
    npActiveInput = inputEl;
    npCurrentVal = inputEl.value.replace(/,/g, '');
    if (npCurrentVal === "0" || npCurrentVal === "0.00") npCurrentVal = "";
    npOriginalVal = npCurrentVal; npIsFirstKey = true;
    let itemName = "", prefix = "正在輸入";
    if (inputEl.classList.contains('item-val-input')) {
        let row = inputEl.closest('.item-row-top');
        let ni = row && row.querySelector('.item-name-input');
        if (ni && ni.value) itemName = ni.value.replace(/^[\p{Emoji}\s]+/u, '').trim();
    } else if (inputEl.id === 'gsbAmt') { itemName = document.getElementById('gsbCard').value; prefix = "入緊 Balance"; }
    else if (inputEl.id === 'baseWealthInput') itemName = "🏦 主戶口結餘";
    else if (inputEl.id === 'totalLdInput') itemName = "🏠 LD 金庫結餘";
    else if (inputEl.id === 'ldTransferAmt') { itemName = "🏦 提取至戶口"; prefix = "輸入金額"; }
    else if (inputEl.id.includes('ldgAmt')) { itemName = document.getElementById('ldgName') ? document.getElementById('ldgName').value.replace(/^[\p{Emoji}\s]+/u, '').trim() : "卡數"; prefix = "記緊卡數"; }
    else if (inputEl.id.includes('quickPropAmt')) itemName = "極速入帳";
    else if (inputEl.classList.contains('prop-val-input')) { itemName = "18C 物業開支"; prefix = "輸入金額"; }
    else itemName = "目標金額";
    document.getElementById('numpadTitle').innerText = itemName ? `${prefix}：${itemName}` : "🔢 輸入金額";
    let revBtn = document.getElementById('npRevertBtn'); if (revBtn) revBtn.style.display = npOriginalVal ? 'block' : 'none';
    updateNumpadDisplay();
    document.getElementById('customNumpad').classList.add('show');
    let view = getActiveScrollContainer(inputEl);
    if (view && inputEl.id !== 'gsbAmt' && !inputEl.id.includes('quickProp')) {
        view.style.paddingBottom = "55vh";
        setTimeout(() => inputEl.scrollIntoView({ behavior: 'smooth', block: 'center' }), 150);
    }
}
function closeCustomNumpad() {
    if (npActiveInput && npCurrentVal !== undefined) {
        try {
            let calcVal = Function('"use strict";return (' + (npCurrentVal || '0') + ')')();
            let parts = calcVal.toString().split('.');
            parts[0] = parts[0].replace(/\B(?=(\d{3})+(?!\d))/g, ",");
            npActiveInput.value = parts.join('.');
            npActiveInput.dispatchEvent(new Event('change', { bubbles: true }));
            npActiveInput.dispatchEvent(new Event('input', { bubbles: true }));
            if (typeof npActiveInput.onchange === 'function') npActiveInput.onchange();
        } catch (e) { npActiveInput.value = npCurrentVal; }
    }
    document.getElementById('customNumpad').classList.remove('show');
    let closed = npActiveInput; npActiveInput = null;
    setTimeout(() => { if (closed) { let v = getActiveScrollContainer(closed); if (v) v.style.paddingBottom = ""; } }, 300);
}
window.npRevert = function() { if (navigator.vibrate) navigator.vibrate(20); npCurrentVal = npOriginalVal; npIsFirstKey = true; updateNumpadDisplay(); };
window.npPress = function(val) { if (navigator.vibrate) navigator.vibrate(15); if (npIsFirstKey) { npCurrentVal = /[+\-*/]/.test(val) ? npCurrentVal + val : val; npIsFirstKey = false; } else npCurrentVal += val; updateNumpadDisplay(); };
window.npDel = function() { if (navigator.vibrate) navigator.vibrate(15); npIsFirstKey = false; npCurrentVal = npCurrentVal.slice(0, -1); updateNumpadDisplay(); };
window.npClear = function() { if (navigator.vibrate) navigator.vibrate(20); npCurrentVal = ""; updateNumpadDisplay(); };
window.npConfirm = function() { if (navigator.vibrate) navigator.vibrate(30); let isGSB = (npActiveInput && npActiveInput.id === 'gsbAmt'); closeCustomNumpad(); if (isGSB && typeof execGlobalSetBalance === 'function') setTimeout(execGlobalSetBalance, 50); };
function updateNumpadDisplay() {
    let el = document.getElementById('numpadLiveVal'); if (!el) return;
    let formatted = (npCurrentVal || "0").replace(/\d+(\.\d+)?/g, m => { let p = m.split('.'); p[0] = p[0].replace(/\B(?=(\d{3})+(?!\d))/g, ","); return p.join('.'); });
    el.innerText = formatted;
    if (npActiveInput) { npActiveInput.value = npCurrentVal === "" ? "" : formatted; npActiveInput.dispatchEvent(new Event('input', { bubbles: true })); }
}

document.addEventListener('keydown', e => {
    const auth = document.getElementById('authScreen');
    if (auth && auth.style.display !== 'none') {
        if (e.key >= '0' && e.key <= '9') authPress(e.key);
        else if (e.key === 'Backspace') authDel();
        return;
    }
    const np = document.getElementById('customNumpad');
    if (np && np.classList.contains('show')) {
        if (['0','1','2','3','4','5','6','7','8','9','.','+','-','*','/'].includes(e.key)) { e.preventDefault(); npPress(e.key); }
        else if (e.key === 'Backspace') { e.preventDefault(); npDel(); }
        else if (e.key === 'Enter') { e.preventDefault(); npConfirm(); }
        else if (e.key === 'Escape') { e.preventDefault(); closeCustomNumpad(); }
        else if (e.key.toLowerCase() === 'c') { e.preventDefault(); npClear(); }
    } else if ((e.key === 'Enter' || e.keyCode === 13) && e.target.tagName === 'INPUT') {
        if (e.target.id === 'customPromptInput') { e.target.blur(); execCustomPrompt(); }
        else if (!e.target.classList.contains('item-name-input')) e.target.blur();
    }
});

// ================= 共用外殼注入 ＋ 下拉更新 ＋ Numpad 向下拉 =================
function initCoreShell(themeColor = '#fffdf9') {
    let meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', themeColor);
    document.documentElement.style.backgroundColor = themeColor;
    document.body.style.backgroundColor = themeColor;
    let appEl = document.getElementById('app'); if (appEl) appEl.style.backgroundColor = themeColor;

    const shell = document.createElement('div');
    shell.innerHTML = `
    <div id="authScreen">
        <div style="font-size: 40px; margin-bottom: 10px;">🔒</div>
        <div style="font-size: 16px; font-weight: 800; color: #5a4b41; letter-spacing: 1px;">Enter Passcode</div>
        <div class="auth-dots-container" id="authDots"><div class="auth-dot"></div><div class="auth-dot"></div><div class="auth-dot"></div><div class="auth-dot"></div></div>
        <div class="auth-numpad">
            <button class="auth-key" onclick="authPress('1')">1</button><button class="auth-key" onclick="authPress('2')">2</button><button class="auth-key" onclick="authPress('3')">3</button>
            <button class="auth-key" onclick="authPress('4')">4</button><button class="auth-key" onclick="authPress('5')">5</button><button class="auth-key" onclick="authPress('6')">6</button>
            <button class="auth-key" onclick="authPress('7')">7</button><button class="auth-key" onclick="authPress('8')">8</button><button class="auth-key" onclick="authPress('9')">9</button>
            <div class="auth-key empty"></div><button class="auth-key" onclick="authPress('0')">0</button><button class="auth-key" onclick="authDel()" style="font-size: 24px; color:#a3968e;">⌫</button>
        </div>
    </div>
    <div id="sidebarModal" class="sidebar-overlay" onclick="closeSidebar()">
        <div class="sidebar-menu" onclick="event.stopPropagation()">
            <div style="padding:0 24px 20px; font-size:22px; font-weight:900; color:#5a4b41; border-bottom:2px solid #ebdccb; margin-bottom:10px;">Menu</div>
            <div class="sidebar-item" onclick="switchApp('index.html')">💰 日常記帳</div>
            <div class="sidebar-item" onclick="switchApp('property.html')">🏠 Household</div>
            <div class="sidebar-item" onclick="switchApp('inventory.html')">📦 存貨管家</div>
            <div class="sidebar-item" onclick="switchApp('packing.html')">✈️ Packing List</div>
        </div>
    </div>
    <div id="syncStatus"><span id="syncIcon" class="sync-pulse">☁️</span><span id="syncText"></span></div>
    <div id="appModal" class="modal-overlay"><div class="modal-card" id="modalContent"></div></div>
    <div id="alertModal" class="modal-overlay" style="z-index: 10000;"><div class="modal-card mini-modal" id="alertContent" style="justify-content:center; text-align:center;"></div></div>
    <div id="customNumpad">
        <div style="width:100%; height:20px; display:flex; justify-content:center; align-items:center; padding-top:6px; cursor:grab;"><div style="width:38px; height:5px; background:#c4c4c8; border-radius:3px;"></div></div>
        <div class="numpad-display-area">
            <div class="numpad-top-title" id="numpadTitle">正在輸入...</div>
            <button id="npRevertBtn" class="emoji-btn" style="position:absolute; top:-20px; right:12px; font-size:16px; padding:0; display:none; filter:grayscale(1); opacity:0.6;" onclick="npRevert()">↩️</button>
            <div class="numpad-formula" id="numpadFormula"></div>
            <div class="numpad-result tabular" id="numpadLiveVal">0</div>
        </div>
        <div class="np-grid-new">
            <button class="np-btn-new np-btn-action" onclick="npClear()">AC</button><button class="np-btn-new np-btn-action" onclick="npPress('/')">÷</button><button class="np-btn-new np-btn-action" onclick="npPress('*')">×</button><button class="np-btn-new np-btn-action" onclick="npDel()">⌫</button>
            <button class="np-btn-new" onclick="npPress('7')">7</button><button class="np-btn-new" onclick="npPress('8')">8</button><button class="np-btn-new" onclick="npPress('9')">9</button><button class="np-btn-new np-btn-action" onclick="npPress('-')">−</button>
            <button class="np-btn-new" onclick="npPress('4')">4</button><button class="np-btn-new" onclick="npPress('5')">5</button><button class="np-btn-new" onclick="npPress('6')">6</button><button class="np-btn-new np-btn-action" onclick="npPress('+')">+</button>
            <button class="np-btn-new" onclick="npPress('1')">1</button><button class="np-btn-new" onclick="npPress('2')">2</button><button class="np-btn-new" onclick="npPress('3')">3</button><button class="np-btn-new np-btn-confirm" onclick="npConfirm()">↵</button>
            <button class="np-btn-new" onclick="npPress('0')">0</button><button class="np-btn-new" onclick="npPress('00')" style="font-size:18px;">00</button><button class="np-btn-new" onclick="npPress('.')" style="font-size:22px; font-weight:700;">.</button>
        </div>
    </div>`;
    document.body.appendChild(shell);

    // Numpad 向下拉關閉
    const npEl = document.getElementById('customNumpad');
    let sy = 0, cy = 0, swiping = false;
    npEl.addEventListener('touchstart', e => { if (e.target.closest('.np-btn-new')) return; sy = cy = e.touches[0].clientY; swiping = true; npEl.style.transition = 'none'; }, { passive: true });
    npEl.addEventListener('touchmove', e => { if (!swiping) return; cy = e.touches[0].clientY; let dy = cy - sy; if (dy > 0) { e.preventDefault(); npEl.style.transform = `translateX(-50%) translateY(${dy}px)`; } }, { passive: false });
    npEl.addEventListener('touchend', () => {
        if (!swiping) return; swiping = false;
        npEl.style.transition = 'transform 0.3s cubic-bezier(0.32, 0.72, 0, 1)';
        if (cy - sy > 40) { npEl.style.transform = `translateX(-50%) translateY(120%)`; closeCustomNumpad(); setTimeout(() => { npEl.style.transform = ''; }, 300); }
        else npEl.style.transform = '';
    }, { passive: true });

    // 下拉更新 Pull-to-Refresh
    let ptrY = 0, ptrX = 0, pulling = false;
    const ptrEl = document.createElement('div');
    ptrEl.innerHTML = '☁️';
    ptrEl.style.cssText = 'position:fixed; top:-50px; left:50%; transform:translateX(-50%); z-index:99999; font-size:24px; background:#fffdf9; border:1px solid #ebdccb; border-radius:50%; width:42px; height:42px; display:flex; justify-content:center; align-items:center; box-shadow:0 4px 12px rgba(138,124,112,0.15); transition:top 0.25s, transform 0.2s; pointer-events:none;';
    document.body.appendChild(ptrEl);
    document.addEventListener('touchstart', e => {
        let sb = getActiveScrollContainer(e.target);
        if (!sb || sb.scrollTop > 0 || e.target.closest('#customNumpad') || document.querySelector('.modal-overlay.show')) return;
        ptrY = e.touches[0].clientY; ptrX = e.touches[0].clientX; pulling = true; ptrEl.style.transition = 'none';
    }, { passive: true });
    document.addEventListener('touchmove', e => {
        if (!pulling) return;
        let dy = e.touches[0].clientY - ptrY, dx = e.touches[0].clientX - ptrX;
        if (Math.abs(dx) > Math.abs(dy) || dy < 0) { pulling = false; ptrEl.style.top = '-50px'; return; }
        ptrEl.style.top = (Math.min(dy * 0.4, 90) - 50) + 'px';
        ptrEl.style.transform = `translateX(-50%) rotate(${dy * 0.5}deg) scale(${dy > 70 ? 1.1 : 1})`;
    }, { passive: true });
    document.addEventListener('touchend', e => {
        if (!pulling) return; pulling = false;
        ptrEl.style.transition = 'top 0.3s, transform 0.3s'; ptrEl.style.top = '-50px';
        if (e.changedTouches[0].clientY - ptrY > 70) { if (navigator.vibrate) navigator.vibrate(20); downloadFromCloud(); }
    }, { passive: true });

    // 免密碼直入檢查
    const lastAuth = localStorage.getItem('appAuthToken');
    if (lastAuth && (Date.now() - parseInt(lastAuth) < LOCK_TIMEOUT_MS)) {
        document.getElementById('authScreen').style.display = 'none';
        document.getElementById('app').style.display = 'flex';
        downloadFromCloud();
    }
}
