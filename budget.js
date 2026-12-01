/* =========================================================
   Budget Engine (原版完整功能) — 上半部
   ========================================================= */
let currentView = 'budget', savingsFilter = 'normal', wishlistFilter = 'all', ledgerViewMode = 'date', savingsTabMode = 'timeline';
let collapsedCats = { income: false, variable: false, fixed: false };
let collapsedLedgerCards = {}, collapsedSavingsMonths = {}, collapsedWlGroups = {};
let isAllSavingsMonthsExpanded = false, editingLedgerId = null, isReturningToStatement = false;
const installmentRegex = /^(.*)\s*\((\d+)\/(\d+)\)$/;
let syncTempData = {};

// ================= 鍵盤推高與自動清理空白項目 =================
document.addEventListener('focus', function(e) {
    if (['INPUT', 'SELECT', 'TEXTAREA'].includes(e.target.tagName)) {
        if (e.target.tagName === 'INPUT' && (e.target.type === 'date' || e.target.type === 'checkbox' || e.target.id === 'gsbAmt')) return;
        let sc = getActiveScrollContainer(e.target);
        if (sc && !e.target.closest('.mini-modal')) sc.style.paddingBottom = "380px";
        let push = () => { if (e.target && (document.activeElement === e.target || npActiveInput === e.target)) e.target.scrollIntoView({ behavior: 'smooth', block: 'center' }); };
        setTimeout(push, 150); setTimeout(push, 350);
    }
}, true);

document.addEventListener('focusout', function(e) {
    if (['INPUT', 'SELECT', 'TEXTAREA'].includes(e.target.tagName)) {
        if (e.target.tagName === 'INPUT' && (e.target.type === 'date' || e.target.type === 'checkbox')) return;
        setTimeout(() => {
            if (npActiveInput) return;
            let sc = getActiveScrollContainer(e.target);
            if (sc) sc.style.paddingBottom = "";
            window.scrollTo(0, 0); document.body.scrollTop = 0; document.documentElement.scrollTop = 0;
            let changed = false, data = curData();
            if (data) {
                ['income', 'variable', 'fixed'].forEach(type => {
                    let oldLen = data[type].length;
                    data[type] = data[type].filter(i => (type === 'variable' && i.name === '💳 卡數') || i.name.trim() !== "" || i.amount.toString().trim() !== "");
                    if (data[type].length !== oldLen) changed = true;
                });
                if (changed) { saveToStorage(); renderLists(); }
            }
        }, 200);
    }
});

// ================= Smart Input & 分類匹配 =================
function applyAutoEmoji(str) {
    let trimmed = str.trim();
    if (/^[\p{Emoji}]/u.test(trimmed)) return trimmed;
    if (!appData.categories || appData.categories.length === 0) appData.categories = JSON.parse(JSON.stringify(defaultCategories));
    let lowerStr = trimmed.toLowerCase();
    for (let cat of appData.categories) {
        let kwArray = (cat.keywords || "").split(',').map(k => k.trim().toLowerCase()).filter(k => k);
        for (let kw of kwArray) if (lowerStr.includes(kw)) return cat.emoji + " " + trimmed;
    }
    return trimmed;
}

function parseSmartInput(val) {
    let instMatch = val.match(/\s*(\(\d+\/\d+\))/);
    let instTag = instMatch ? instMatch[1] : "";
    let textWithoutInst = val.replace(/\s*\(\d+\/\d+\)/, '').trim();
    let numMatch = textWithoutInst.match(/(?:^|\s)(\d+(?:\.\d+)?(?:[+\-*/]\d+(?:\.\d+)?)*)(?=\s|$)/);
    if (numMatch) {
        let calculated = getValidNumber(numMatch[1]);
        if (calculated !== null && calculated > 0) {
            return { name: textWithoutInst.replace(numMatch[0], ' ').replace(/\s+/g, ' ').trim(), amt: calculated, instTag };
        }
    }
    return { name: val, amt: null, instTag };
}

function parseLedgerSmartInput(val) {
    let matchedCard = null, wordToRemove = "", parts = val.toLowerCase().split(/\s+/);
    if (appData.cards) {
        for (let c of appData.cards) {
            let alias = appData.cardAliases && appData.cardAliases[c] ? appData.cardAliases[c].toLowerCase() : "";
            if (alias && parts.includes(alias)) { matchedCard = c; wordToRemove = alias; break; }
        }
        if (!matchedCard) {
            for (let c of appData.cards) {
                let cl = c.toLowerCase(), cn = cl.replace(/\s+/g, '');
                for (let p of parts) {
                    if (isNaN(p) && p.length >= 2 && (cl.includes(p) || cn.includes(p) || p.includes(cn))) { matchedCard = c; wordToRemove = p; break; }
                }
                if (matchedCard) break;
            }
        }
    }
    let s = val;
    if (matchedCard && wordToRemove) {
        let esc = wordToRemove.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        s = s.replace(new RegExp(`(?:^|\\s)${esc}(?=\\s|$)`, 'i'), ' ').replace(/\s+/g, ' ').trim();
    }
    let parsed = parseSmartInput(s);
    return { name: parsed.name, amt: parsed.amt, card: matchedCard };
}

function renderTimelineRowWithDiff(label, oldV, newV) {
    let diff = newV - oldV, diffStr = Math.abs(diff) > 0.01 ? (diff > 0 ? `(+${formatNumberWithComma(diff)})` : `(-${formatNumberWithComma(Math.abs(diff))})`) : '';
    let newColor = newV < 0 ? '#c94a4a' : '#6B8E75';
    let diffHtml = diffStr ? `<div style="font-size:10px; opacity:0.8; color:#a3968e; margin-top:2px;">${diffStr}</div>` : '';
    return `<div style="display:flex; justify-content:space-between; align-items:flex-start; font-size:12px; font-weight:800; padding:4px 0; max-width:100%;"><span style="color:#8a7c72; flex-shrink:0; width:70px; white-space:nowrap; padding-top:2px;">${label}</span><div style="display:flex; flex-direction:column; align-items:flex-end; flex:1; min-width:0;"><div style="display:flex; align-items:center; justify-content:flex-end; gap:6px; width:100%;"><span style="text-decoration:line-through; opacity:0.5; color:#a3968e; text-align:right; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; flex:1; min-width:0;" class="tabular">$${formatNumberWithComma(oldV)}</span><span style="color:#a3968e; flex-shrink:0;">➡️</span><span style="color:${newColor}; text-align:right; white-space:nowrap; flex-shrink:0;" class="tabular">$${formatNumberWithComma(newV)}</span></div>${diffHtml}</div></div>`;
}

function renderArrowDiff(label, oldStr, newStr, append = '') {
    let appendHtml = `<div style="font-size:10px; opacity:0.8; color:#a3968e; margin-top:2px; text-align:right; width:100%; min-height:14px; line-height:1.2;">${append || ''}</div>`;
    return `<div style="display:flex; justify-content:space-between; align-items:flex-start; font-size:12px; font-weight:800; padding:4px 0; max-width:100%;"><span style="color:#8a7c72; flex-shrink:0; width:70px; white-space:nowrap; padding-top:2px;">${label}</span><div style="display:flex; flex-direction:column; align-items:flex-end; flex:1; min-width:0;"><div style="display:grid; grid-template-columns: 1fr 24px 1fr; align-items:center; width:100%; gap:4px;"><span style="text-decoration:line-through; opacity:0.5; color:#a3968e; text-align:right; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">${oldStr}</span><span style="color:#a3968e; text-align:center; display:flex; justify-content:center;">➡️</span><span style="color:#b84a4a; text-align:left; white-space:nowrap;">${newStr}</span></div>${appendHtml}</div></div>`;
}

window.openCategoryPicker = function(mode, targetId) {
    if (!appData.categories || appData.categories.length === 0) appData.categories = JSON.parse(JSON.stringify(defaultCategories));
    let html = `<div class="modal-title" style="margin-bottom:12px;">🏷️ 選擇分類</div><div style="display:flex; flex-wrap:wrap; gap:8px; margin-bottom:16px;">`;
    appData.categories.forEach(c => {
        let onClickStr = mode === 'input'
            ? `let el = document.getElementById('${targetId}'); if(el){ let rawName = el.value.replace(/^[\\p{Emoji}\\s]+/u, '').trim(); el.value = '${c.emoji} ' + rawName; el.dispatchEvent(new Event('change')); } closeAlertModal();`
            : `let l = appData.ledger.find(x => x.id === '${targetId}'); if(l){ let rawName = l.name.replace(/^[\\p{Emoji}\\s]+/u, '').trim(); l.name = '${c.emoji} ' + rawName; takeSnapshot(); saveToStorage(); updateAutoCardSum(); openLedgerStatement(); renderLists(); } closeAlertModal();`;
        html += `<button class="modal-btn" style="width:auto; margin:0; padding:6px 12px; background:#fffdf9; border:1px solid #ebdccb;" onclick="${onClickStr}">${c.emoji} ${escapeHTML(c.name)}</button>`;
    });
    html += `<button class="modal-btn" style="width:auto; margin:0; padding:6px 12px; background:#f4eee3; border:1px dashed #a3968e;" onclick="closeAlertModal(); openCategoryManager();">➕ 新增</button></div><div class="modal-2x2-grid" style="margin-top:0;"><button class="modal-2x2-btn btn-earth-close" onclick="closeAlertModal()">取消</button></div>`;
    showAlertModal(html);
};

// ================= 📊 統計圖表與分類管理 =================
window.openStatisticsModal = function() {
    if (!appData.categories || appData.categories.length === 0) appData.categories = JSON.parse(JSON.stringify(defaultCategories));
    if (!appData.cardBalances) appData.cardBalances = {};
    let totalSpent = 0, catTotals = {}, unallocatedList = [], otherList = [];
    appData.categories.forEach(c => catTotals[c.emoji] = { name: c.name, amt: 0, items: [] });

    const processItem = (itemName, amt) => {
        if (amt <= 0) return;
        totalSpent += amt;
        let foundCat = appData.categories.find(c => itemName.startsWith(c.emoji));
        if (foundCat) { catTotals[foundCat.emoji].amt += amt; catTotals[foundCat.emoji].items.push({ name: itemName, amt }); }
        else otherList.push({ name: itemName, amt });
    };

    let varItems = (curData() && curData().variable) ? curData().variable.filter(i => i.name !== "💳 卡數" && i.name !== "🐷 草錢") : [];
    varItems.forEach(i => processItem(i.name, parseCalculatedValue(i.amount)));

    let mEntries = appData.ledger ? appData.ledger.filter(l => l.month === currentMonth && l.year === displayYear) : [];
    let cGroups = {}; mEntries.forEach(l => { if (!cGroups[l.card]) cGroups[l.card] = []; cGroups[l.card].push(l); });
    Object.keys(appData.cardBalances).forEach(k => { let p = k.split('_'); if (p.length === 3 && parseInt(p[0]) === displayYear && parseInt(p[1]) === currentMonth && !cGroups[p[2]]) cGroups[p[2]] = []; });
    Object.keys(cGroups).forEach(cName => {
        let manualSum = 0;
        cGroups[cName].forEach(l => { if (l.amount > 0) { manualSum += l.amount; processItem(l.name, l.amount); } });
        let bal = appData.cardBalances[`${displayYear}_${currentMonth}_${cName}`];
        if (bal !== undefined && bal > manualSum && (bal - manualSum) > 0.01) { unallocatedList.push({ card: cName, amt: bal - manualSum }); totalSpent += (bal - manualSum); }
    });

    let chartData = [], colorIdx = 0;
    Object.keys(catTotals).forEach(emoji => { if (catTotals[emoji].amt > 0) { chartData.push({ type: 'cat', emoji, name: catTotals[emoji].name, amt: catTotals[emoji].amt, color: chartColors[colorIdx++ % chartColors.length] }); } });
    let otherSum = otherList.reduce((s, i) => s + i.amt, 0);
    if (otherSum > 0) chartData.push({ type: 'other', emoji: '❓', name: '其他', amt: otherSum, color: '#d3c9c1' });
    let unallocColors = ['#d6cdc4', '#e2dad1', '#ede6de'];
    unallocatedList.forEach((u, i) => {
        let alias = appData.cardAliases && appData.cardAliases[u.card] ? appData.cardAliases[u.card] : u.card;
        chartData.push({ type: 'unalloc', emoji: '💳', name: `Unallo. (${escapeHTML(alias)})`, amt: u.amt, color: unallocColors[i % unallocColors.length] });
    });
    chartData.sort((a, b) => b.amt - a.amt);

    let gradientStr = "", curDeg = 0, listHtml = "";
    if (totalSpent <= 0) { gradientStr = "#f0ebe6 0deg 360deg"; listHtml = `<div class="empty-state">今個月仲未有洗費紀錄！</div>`; }
    else {
        chartData.forEach((d, idx) => {
            let pct = d.amt / totalSpent, deg = pct * 360;
            gradientStr += `${d.color} ${curDeg}deg ${curDeg + deg}deg, `; curDeg += deg;
            let detailsHtml = '';
            if (d.type === 'cat' && catTotals[d.emoji].items.length > 0) {
                detailsHtml = `<div style="margin-top:6px; padding:6px; background:#fff; border-radius:6px; border:1px solid #f0ebe6; display:none;" id="stat_det_${d.emoji}">${catTotals[d.emoji].items.map(i => `<div style="display:flex; justify-content:space-between; font-size:12px; color:#8a7c72; padding:2px 0;"><span>${escapeHTML(i.name)}</span><span class="tabular">$${formatNumberWithComma(i.amt)}</span></div>`).join('')}</div>`;
            } else if (d.type === 'other') {
                detailsHtml = `<div style="margin-top:6px; padding:6px; background:#fff; border-radius:6px; border:1px solid #f0ebe6; display:none;" id="stat_det_other">${otherList.map(i => `<div style="display:flex; justify-content:space-between; font-size:12px; color:#8a7c72; padding:2px 0;"><span>${escapeHTML(i.name)}</span><span class="tabular">$${formatNumberWithComma(i.amt)}</span></div>`).join('')}</div>`;
            }
            let tid = d.type === 'cat' ? d.emoji : (d.type === 'other' ? 'other' : `unalloc_${idx}`);
            let clickAttr = (d.type === 'cat' || d.type === 'other') ? `onclick="let el=document.getElementById('stat_det_${tid}'); if(el) el.style.display=el.style.display==='none'?'block':'none';"` : '';
            listHtml += `<div style="border-bottom:1px dashed #ebdccb; padding:10px 0;"><div class="cat-stat-row" style="border:none; padding:0; ${(d.type==='cat'||d.type==='other')?'cursor:pointer;':''}" ${clickAttr}><span class="cat-color-dot" style="background:${d.color};"></span><div style="display:flex; align-items:center; gap:6px;"><span style="white-space:nowrap; overflow:hidden; text-overflow:ellipsis; max-width:145px;">${d.emoji} ${d.name}</span><span style="font-size:11px; color:#a3968e; font-weight:700;">${Math.round(pct*100)}%</span></div><div class="tabular" style="text-align:right;">$${formatNumberWithComma(d.amt)}</div></div>${detailsHtml}</div>`;
        });
        gradientStr = gradientStr.slice(0, -2);
    }

    showModal(`<div class="modal-title" style="margin-bottom:8px;">📊 ${monthNames[currentMonth-1]} ${displayYear} 洗費分佈</div><div style="text-align:center; margin-bottom:20px;"><button class="btn-text" style="color:#5a4b41; background:#f4eee3 !important; border-radius:8px;" onclick="openCategoryManager()">🏷️ Category setting</button></div><div class="donut-chart-container"><div class="donut-chart" style="background:conic-gradient(${gradientStr});"></div><div class="donut-hole"><span style="font-size:11px; color:#8a7c72; font-weight:800;">Total</span><span class="tabular" style="font-size:16px; font-weight:900; color:#5a4b41;">$${formatNumberWithComma(totalSpent)}</span></div></div><div style="background:#fcfaf4; border:1px solid #ebdccb; border-radius:12px; padding:8px 14px; margin-bottom:16px;">${listHtml}</div><div class="modal-2x2-grid" style="margin-top:auto !important; padding-top:16px; display:block;"><button class="modal-btn btn-earth-close" style="margin:0;" onclick="closeModal()">關閉</button></div>`);
};

window.openCategoryManager = function() {
    if (!appData.categories || appData.categories.length === 0) appData.categories = JSON.parse(JSON.stringify(defaultCategories));
    let catHtml = appData.categories.map((c, i) => `<div class="cat-manager-row"><span class="drag-handle" style="font-size:16px;">≡</span><input type="text" value="${c.emoji}" class="modal-input" style="width:40px; padding:6px; text-align:center;" onchange="updateCat(${i},'emoji',this.value)"><input type="text" value="${escapeHTML(c.name)}" class="modal-input" placeholder="分類名稱" style="flex:1; padding:6px;" onchange="updateCat(${i},'name',this.value)"><input type="text" value="${escapeHTML(c.keywords||'')}" class="modal-input" placeholder="關鍵字 (逗號分隔)" style="flex:1.5; padding:6px; font-size:11px;" onchange="updateCat(${i},'keywords',this.value)"><button class="emoji-btn" style="color:#c94a4a;" onclick="deleteCat(${i})">🗑️</button></div>`).join('');
    showModal(`<div class="modal-title">🏷️ 管理分類 (Category)</div><p style="font-size:12px; color:#8a7c72; text-align:center; margin-bottom:16px;">設定 Emoji 同關鍵字。入數時打中關鍵字就會自動套用該 Emoji！</p><div style="flex:1; overflow-y:auto; padding:2px; margin-bottom:12px;">${catHtml}<button class="modal-btn" style="background:#fff; border:1px dashed #ebdccb; color:#8a7c72; margin-top:8px;" onclick="addCat()">➕ 新增分類</button></div><div class="modal-2x2-grid" style="margin-top:auto !important; padding-top:16px; display:block;"><button class="modal-btn btn-earth-primary" style="margin:0;" onclick="openStatisticsModal()">✅ 儲存並返回</button></div>`);
};
window.updateCat = function(idx, field, val) { takeSnapshot(); appData.categories[idx][field] = val; saveToStorage(); };
window.addCat = function() { takeSnapshot(); appData.categories.push({ id: generateId(), emoji: "🏷️", name: "新分類", keywords: "" }); saveToStorage(); openCategoryManager(); };
window.deleteCat = function(idx) { takeSnapshot(); appData.categories.splice(idx, 1); saveToStorage(); openCategoryManager(); };

// ================= ⚙️ 設定、範本管理 & Export/Import =================
window.openResetMenu = function() {
    let tplStatus = appData.customTemplate ? `<span style="color:#6B8E75;">✅ 專屬範本 (來自 ${monthNames[appData.customTemplate.sourceMonth-1]} ${appData.customTemplate.sourceYear})</span>` : `<span style="color:#8a7c72;">Default setting</span>`;
    let tplActions = appData.customTemplate ? `<button class="modal-btn" style="background:#f4eee3; color:#5a4b41; flex:1; margin:0; padding:8px 4px;" onclick="previewTemplate()">👀 預覽</button><button class="modal-btn" style="background:#fcf0f0; color:#c94a4a; flex:0.4; margin:0; padding:8px 4px;" onclick="clearCustomTemplate()">🗑️</button>` : `<button class="modal-btn" style="background:#f4eee3; color:#5a4b41; flex:1; margin:0; padding:8px 4px;" onclick="previewTemplate()">👀 Preview</button>`;
    let yOpts = ''; for (let y = realCurrentYear - 1; y <= realCurrentYear + 1; y++) yOpts += `<option value="${y}" ${y===displayYear?'selected':''}>${y}</option>`;
    let mOpts = monthNames.map((m, i) => `<option value="${i+1}" ${i+1===currentMonth?'selected':''}>${m}</option>`).join('');

    showModal(`<div class="modal-title">⚙️ 設定與管理</div>
        <button class="modal-btn" style="background:#f4eee3; color:#5a4b41; margin-bottom:16px; border:1px dashed #ebdccb;" onclick="openCategoryManager()">🏷️ 管理自動分類 (Categories) 及關鍵字</button>
        <div style="background:#fcfaf4; border:1px solid #ebdccb; border-radius:12px; padding:16px; margin-bottom:16px;">
            <div style="font-size:15px; font-weight:900; color:#5a4b41; margin-bottom:12px;">📝 Template setting</div>
            <div style="background:#fffdf9; border:1px solid #ebdccb; padding:12px; border-radius:8px; margin-bottom:12px;">
                <div style="font-size:13px; font-weight:800; color:#5a4b41; margin-bottom:6px;">Step 1️⃣：Select Template</div>
                <div style="font-size:11px; margin-bottom:8px; font-weight:800;">Current template: ${tplStatus}</div>
                <div style="display:flex; gap:8px; margin-bottom:8px;"><select id="tplSelectYear" style="flex:1;">${yOpts}</select><select id="tplSelectMonth" style="flex:1;">${mOpts}</select></div>
                <div style="display:flex; gap:6px;"><button class="modal-btn" style="background:#ebdccb; color:#5a4b41; margin:0; flex:1.2;" onclick="saveSelectedAsTemplate()">💾 Save template</button>${tplActions}</div>
            </div>
            <div style="background:#fffdf9; border:1px solid #ebdccb; padding:12px; border-radius:8px;">
                <div style="font-size:13px; font-weight:800; color:#5a4b41; margin-bottom:6px;">Step 2️⃣：套用 Template</div>
                <div style="display:flex; gap:6px;"><button class="modal-btn" style="margin:0; flex:1; background:#f4eee3; color:#5a4b41;" onclick="confirmSingleMonthReset()">💾 Only this mth</button><button class="modal-btn" style="margin:0; flex:1; background:#ebdccb; color:#5a4b41;" onclick="openBatchApplyTemplateModal()">🚀 Until..</button></div>
            </div>
        </div>
        <div style="background:#fcf0f0; border:1px solid #f2c8c8; border-radius:12px; padding:16px; margin-bottom:16px;">
            <div style="font-size:14px; font-weight:800; color:#c94a4a; margin-bottom:6px;">🚨 核彈級全部重置 (Factory Reset)</div>
            <button class="modal-btn btn-earth-danger" style="margin:0; background:#c94a4a; color:#fff;" onclick="confirmAllReset()">⚠️ 全部清空</button>
        </div>
        <div style="background:#f2f7f2; border:1px solid #dceddc; border-radius:12px; padding:16px; margin-bottom:16px;">
            <div style="font-size:14px; font-weight:800; color:#527a5d; margin-bottom:10px;">Export & Import</div>
            <div style="display:flex; gap:8px;"><button class="modal-btn" style="margin:0; flex:1; background:#fff; color:#527a5d; border:1px solid #dceddc;" onclick="openExportModal()">📤 Export</button><button class="modal-btn" style="margin:0; flex:1; background:#527a5d; color:#fff;" onclick="importData()">📥 Import</button></div>
        </div>`);
};

window.openExportModal = function() {
    showModal(`<div class="modal-title">📤 選擇匯出資料</div><div style="background:#fcfaf4; border:1px solid #ebdccb; border-radius:12px; padding:16px; margin-bottom:16px; display:flex; flex-direction:column; gap:14px;">
        <label style="display:flex; align-items:center; gap:8px; font-weight:800; color:#5a4b41; font-size:14px;"><input type="checkbox" id="exp_budget" checked> 💰 日常記帳及卡數</label>
        <label style="display:flex; align-items:center; gap:8px; font-weight:800; color:#5a4b41; font-size:14px;"><input type="checkbox" id="exp_savings" checked> 🌱 草錢、專項金庫、目標及願望</label>
        <label style="display:flex; align-items:center; gap:8px; font-weight:800; color:#5a4b41; font-size:14px;"><input type="checkbox" id="exp_property" checked> 🏠 18C 物業開支</label>
        <label style="display:flex; align-items:center; gap:8px; font-weight:800; color:#5a4b41; font-size:14px;"><input type="checkbox" id="exp_inventory" checked> 📦 存貨管家</label>
        <label style="display:flex; align-items:center; gap:8px; font-weight:800; color:#5a4b41; font-size:14px;"><input type="checkbox" id="exp_packing" checked> ✈️ Packing List 及範本</label>
        <label style="display:flex; align-items:center; gap:8px; font-weight:800; color:#5a4b41; font-size:14px;"><input type="checkbox" id="exp_settings" checked> ⚙️ 系統設定 (分類、信用卡)</label>
    </div><div class="modal-2x2-grid"><button class="modal-2x2-btn btn-earth-close" onclick="openResetMenu()">返回</button><button class="modal-2x2-btn btn-earth-primary" style="background:#527a5d; color:#fff;" onclick="execCustomExport()">✅ 匯出 (Export)</button></div>`);
};

window.execCustomExport = function() {
    let out = { isModular: true, version: "2.1", timestamp: new Date().toISOString() };
    let cApp = JSON.parse(JSON.stringify(appData)), cW = JSON.parse(JSON.stringify(wealthData));
    if (document.getElementById('exp_budget').checked) out.budget = { years: cApp.years||{}, ledger: cApp.ledger||[], cardBalances: cApp.cardBalances||{}, cardPaid: cApp.cardPaid||{}, deficitChecked: cApp.deficitChecked||{}, activeSettings: cApp.settings||{}, customTemplate: cApp.customTemplate||null };
    if (document.getElementById('exp_savings').checked) out.savings = { wealthData: cW, wishlist: cApp.wishlist||[], projects: cApp.projects||[], vaults: cApp.vaults||[] };
    if (document.getElementById('exp_property').checked) out.property = cApp.property || { years: {} };
    if (document.getElementById('exp_packing').checked) out.packing = { packingMaster: cApp.packingMaster||[], packingState: cApp.packingState||null, packingTemplates: cApp.packingTemplates||[] };
    if (document.getElementById('exp_settings').checked) out.settings = { progressSettings, categories: cApp.categories||[], cards: cApp.cards||[], cardAliases: cApp.cardAliases||{}, cardSettings: cApp.cardSettings||{}, defaultCard: cApp.defaultCard||"" };
    if (document.getElementById('exp_inventory').checked) out.inventory = { data: JSON.parse(localStorage.getItem('inventoryData')||'[]'), loc: JSON.parse(localStorage.getItem('locations')||'[]'), cat: JSON.parse(localStorage.getItem('categories')||'[]'), adhoc: JSON.parse(localStorage.getItem('adHocList')||'[]') };
    let jsonStr = JSON.stringify(out), fileName = `Budget_Backup_${displayYear}_${currentMonth}.json`;
    if (navigator.share && navigator.canShare) {
        let file = new File([jsonStr], fileName, { type: "application/json" });
        if (navigator.canShare({ files: [file] })) { navigator.share({ title: 'Budget Backup', files: [file] }).then(() => { showToast("📤 成功叫出分享選單"); closeModal(); }).catch(() => {}); return; }
    }
    let dl = document.createElement('a'); dl.href = "data:text/json;charset=utf-8," + encodeURIComponent(jsonStr); dl.download = fileName;
    document.body.appendChild(dl); dl.click(); dl.remove(); closeModal();
};

window.importData = function() {
    let inp = document.createElement('input'); inp.type = 'file'; inp.accept = '.json';
    inp.onchange = e => {
        let r = new FileReader();
        r.onload = async ev => {
            try {
                let imp = JSON.parse(ev.target.result); takeSnapshot();
                if (!imp.isModular) {
                    if (imp.appData && imp.wealthData) { appData = imp.appData; wealthData = imp.wealthData; if (imp.settings) progressSettings = imp.settings; }
                    else return customAlert("檔案格式唔啱！");
                } else {
                    if (imp.budget) { appData.years = imp.budget.years||appData.years; appData.ledger = imp.budget.ledger||appData.ledger; appData.cardBalances = imp.budget.cardBalances||appData.cardBalances; if (imp.budget.cardPaid) appData.cardPaid = imp.budget.cardPaid; if (imp.budget.deficitChecked) appData.deficitChecked = imp.budget.deficitChecked; if (imp.budget.activeSettings) appData.settings = imp.budget.activeSettings; appData.customTemplate = imp.budget.customTemplate||appData.customTemplate; }
                    if (imp.savings) { wealthData = imp.savings.wealthData||wealthData; appData.wishlist = imp.savings.wishlist||appData.wishlist; appData.projects = imp.savings.projects||appData.projects; if (imp.savings.vaults) appData.vaults = imp.savings.vaults; }
                    if (imp.property) appData.property = imp.property;
                    if (imp.packing) { if (imp.packing.packingMaster) appData.packingMaster = imp.packing.packingMaster; if (imp.packing.packingState) appData.packingState = imp.packing.packingState; if (imp.packing.packingTemplates) appData.packingTemplates = imp.packing.packingTemplates; }
                    if (imp.settings) { progressSettings = imp.settings.progressSettings||progressSettings; appData.categories = imp.settings.categories||appData.categories; appData.cards = imp.settings.cards||appData.cards; appData.cardAliases = imp.settings.cardAliases||appData.cardAliases; appData.cardSettings = imp.settings.cardSettings||appData.cardSettings; appData.defaultCard = imp.settings.defaultCard||appData.defaultCard; }
                    if (imp.inventory) { localStorage.setItem('inventoryData', JSON.stringify(imp.inventory.data||[])); localStorage.setItem('locations', JSON.stringify(imp.inventory.loc||[])); localStorage.setItem('categories', JSON.stringify(imp.inventory.cat||[])); localStorage.setItem('adHocList', JSON.stringify(imp.inventory.adhoc||[])); }
                }
                saveToStorage(); showToast("☁️ 正在強行覆蓋雲端..."); await syncToGoogleSheet();
                showToast("✅ 成功載入備份！"); setTimeout(() => location.reload(), 500);
            } catch (err) { customAlert("讀取失敗！檔案可能已損壞。"); }
        };
        r.readAsText(e.target.files[0]);
    };
    inp.click();
};

window.saveSelectedAsTemplate = function() {
    let y = parseInt(document.getElementById('tplSelectYear').value), m = parseInt(document.getElementById('tplSelectMonth').value);
    if (!appData.years[y]) initYear(y);
    let td = appData.years[y][m];
    let getClean = n => { let mm = n.match(installmentRegex); return mm ? mm[1].trim() : n.replace("草錢project:", "").trim(); };
    let renderCb = (type, list) => !list || !list.length ? `<div style="font-size:12px; color:#a3968e;">無項目</div>` : list.map(i => {
        let cn = getClean(i.name), mand = (type==='income'||type==='fixed'||(type==='variable'&&(cn==='💳 卡數'||cn==='🐷 草錢')));
        let amtStr = (type==='variable'&&cn==='🐷 草錢') ? `<span style="font-size:11px; color:#c94a4a; margin-left:auto;">不保留銀碼</span>` : (i.amount ? `<span class="tabular" style="font-size:13px; font-weight:800; margin-left:auto;">$${formatNumberWithComma(parseCalculatedValue(i.amount))}</span>` : '');
        return `<label style="display:flex; align-items:center; gap:8px; font-size:14px; font-weight:700; color:#5a4b41; padding:6px 0; border-bottom:1px dashed #f0ebe6;"><input type="checkbox" class="tpl-cb-${type}" value="${escapeHTML(cn)}" data-amt="${i.amount}" checked ${mand?'disabled':''}><div style="display:flex; align-items:center; flex:1; min-width:0;">${mand?'🔒 ':''}<span style="white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${escapeHTML(cn)}</span>${amtStr}</div></label>`;
    }).join('');
    showModal(`<div class="modal-title">💾 篩選 Template 內容</div><div style="flex:1; overflow-y:auto; border:1px solid #ebdccb; border-radius:10px; padding:12px; margin-bottom:16px; background:#fffdf9;"><div style="font-size:13px; font-weight:800; color:#527a5d; margin-bottom:4px;">🟢 Income</div><div style="margin-bottom:14px;">${renderCb('income', td.income)}</div><div style="font-size:13px; font-weight:800; color:#a63f3f; margin-bottom:4px;">🔴 Variable Exp.</div><div style="margin-bottom:14px;">${renderCb('variable', td.variable)}</div><div style="font-size:13px; font-weight:800; color:#a63f3f; margin-bottom:4px;">🔴 Fixed Exp.</div><div>${renderCb('fixed', td.fixed)}</div></div><div class="modal-2x2-grid"><button class="modal-2x2-btn btn-earth-close" onclick="openResetMenu()">返回</button><button class="modal-2x2-btn btn-earth-primary" onclick="execSaveSelectedAsTemplate(${y},${m})">✅ 確定儲存</button></div>`);
};
window.execSaveSelectedAsTemplate = function(y, m) {
    takeSnapshot();
    let ext = t => Array.from(document.querySelectorAll(`.tpl-cb-${t}`)).filter(cb => cb.checked || cb.disabled).map(cb => ({ name: cb.value, amount: (cb.value==="🐷 草錢"||cb.value==="💳 卡數") ? "" : (cb.getAttribute('data-amt')||"") }));
    appData.customTemplate = { sourceYear: y, sourceMonth: m, income: ext('income'), variable: ext('variable'), fixed: ext('fixed') };
    saveToStorage(); openResetMenu(); showToast('💾 成功設定新範本');
};
window.previewTemplate = function() {
    let tpl = appData.customTemplate || { income: defaultIncome, variable: defaultVariableExpenses, fixed: defaultFixedExpenses };
    let r = (t, l, c) => `<div style="margin-bottom:12px;"><div style="font-size:12px; font-weight:800; color:${c}; margin-bottom:4px;">${t}</div>${l.map(i => `<div style="display:flex; justify-content:space-between; font-size:13px; padding:4px 0; border-bottom:1px solid #f0ebe6;"><span>${escapeHTML(i.name)}</span><span class="tabular" style="font-weight:800;">${i.amount?'$'+formatNumberWithComma(parseCalculatedValue(i.amount)):''}</span></div>`).join('')}</div>`;
    showModal(`<div class="modal-title">👀 Template Preview</div><div style="overflow-y:auto; padding:12px; border:1px solid #ebdccb; border-radius:10px; background:#fffdf9;">${r('🟢 Income', tpl.income, '#527a5d')}${r('🔴 Variable Exp.', tpl.variable, '#a63f3f')}${r('🔴 Fixed Exp.', tpl.fixed, '#a63f3f')}</div><div class="modal-2x2-grid" style="display:block;"><button class="modal-btn btn-earth-close" style="margin:0;" onclick="openResetMenu()">返回</button></div>`);
};
window.clearCustomTemplate = function() { customConfirm('確定還原為出廠預設 Template？', () => { takeSnapshot(); delete appData.customTemplate; saveToStorage(); openResetMenu(); showToast('🗑️ 已還原為出廠預設'); }); };
window.confirmSingleMonthReset = function() {
    customConfirm(`確定將 <b>${monthNames[currentMonth-1]} ${displayYear}</b> 還原至 Template？`, () => {
        takeSnapshot(); let tpl = appData.customTemplate || { income: defaultIncome, variable: defaultVariableExpenses, fixed: defaultFixedExpenses };
        ['income', 'variable', 'fixed'].forEach(t => {
            curData()[t] = JSON.parse(JSON.stringify(tpl[t])).map(i => ({...i, id: generateId()}));
            if (t === 'variable' && !curData()[t].find(i => i.name === "💳 卡數")) curData()[t].unshift({ id: generateId(), name: "💳 卡數", amount: "" });
        });
        appData.ledger = appData.ledger.filter(l => !(l.month === currentMonth && l.year === displayYear));
        if (appData.cardBalances) Object.keys(appData.cardBalances).forEach(k => { if (k.startsWith(`${displayYear}_${currentMonth}_`)) delete appData.cardBalances[k]; });
        saveToStorage(); renderAllViews(); closeModal(); showToast('🔄 已重置當月');
    });
};
window.confirmAllReset = function() {
    customConfirm('🚨 確定清空所有紀錄、願望、目標同各月預算？', () => {
        takeSnapshot(); let kc = appData.cards, kd = appData.defaultCard, ks = progressSettings, kt = appData.customTemplate;
        appData = { settings: { activeYear: defaultYear, activeMonth: defaultMonth }, years: {}, wishlist: [], projects: [], vaults: [], cards: kc, cardAliases: {}, defaultCard: kd, ledger: [], cardBalances: {}, cardPaid: {}, pendingItems: [], customTemplate: kt };
        wealthData = { years: {}, baseWealth: "", asAtMonth: defaultMonth, asAtYear: defaultYear }; progressSettings = ks;
        displayYear = defaultYear; currentMonth = defaultMonth; wlAsAtYear = defaultYear; wlAsAtMonth = defaultMonth;
        initYear(displayYear); initYear(displayYear + 1); saveToStorage(); switchView('budget'); closeModal(); showToast('🚨 已徹底清空');
    });
};
window.openBatchApplyTemplateModal = function() {
    let startAbs = displayYear * 12 + currentMonth, maxAbs = (displayYear + 1) * 12 + 12, html = '', curY = -1;
    for (let abs = startAbs; abs <= maxAbs; abs++) {
        let y = Math.floor((abs - 1) / 12), m = (abs - 1) % 12 + 1;
        if (y !== curY) { if (curY !== -1) html += `</div>`; html += `<div style="font-size:13px; font-weight:900; color:#5a4b41; margin:12px 0 6px; border-bottom:1px dashed #ebdccb; padding-bottom:4px;">📅 ${y}</div><div style="display:grid; grid-template-columns:1fr 1fr; gap:8px;">`; curY = y; }
        html += `<label style="display:flex; align-items:center; gap:8px; font-size:14px; font-weight:700; color:#5a4b41; padding:4px 0;"><input type="radio" name="batchTplTarget" value="${y}_${m}"> <span>${monthNames[m-1]}</span></label>`;
    }
    if (curY !== -1) html += `</div>`;
    showModal(`<div class="modal-title">🚀 批量套用 Template</div><div style="flex:1; overflow-y:auto; border:1px solid #ebdccb; border-radius:10px; padding:4px 16px 16px; margin-bottom:16px; background:#fffdf9;">${html}</div><div class="modal-2x2-grid"><button class="modal-2x2-btn btn-earth-close" onclick="openResetMenu()">返回</button><button class="modal-2x2-btn btn-earth-primary" onclick="execBatchApplyTemplate()">✅ 確定套用</button></div>`);
};
window.execBatchApplyTemplate = function() {
    let sel = document.querySelector('input[name="batchTplTarget"]:checked'); if (!sel) return customAlert('請選擇結束月份！');
    takeSnapshot(); let [ty, tm] = sel.value.split('_').map(Number), tpl = appData.customTemplate || { income: defaultIncome, variable: defaultVariableExpenses, fixed: defaultFixedExpenses };
    for (let abs = displayYear * 12 + currentMonth; abs <= ty * 12 + tm; abs++) {
        let y = Math.floor((abs - 1) / 12), m = (abs - 1) % 12 + 1; initYear(y);
        ['income', 'variable', 'fixed'].forEach(t => {
            let kept = (appData.years[y][m][t] || []).filter(i => installmentRegex.test(i.name) || i.name.startsWith("草錢project:"));
            let nl = JSON.parse(JSON.stringify(tpl[t])).map(i => ({...i, id: generateId()}));
            if (t === 'variable' && !nl.find(i => i.name === "💳 卡數")) nl.unshift({ id: generateId(), name: "💳 卡數", amount: "" });
            appData.years[y][m][t] = [...nl, ...kept];
        });
    }
    saveToStorage(); renderAllViews(); closeModal(); showToast(`🚀 已套用至 ${monthNames[tm-1]} ${ty}`);
};

// ================= 🏦 轉帳 Overview Checklist =================
window.toggleOverviewItemPaid = function(type, id) { takeSnapshot(); let it = curData()[type] && curData()[type].find(i => i.id === id); if (it) it.isPaid = !it.isPaid; saveToStorage(); renderLists(); openTransferOverview(); };
window.toggleOverviewCardPaid = function(cName) {
    takeSnapshot(); if (!appData.cardPaid) appData.cardPaid = {};
    let k = `${displayYear}_${currentMonth}_${cName}`; appData.cardPaid[k] = !appData.cardPaid[k];
    let entries = appData.ledger.filter(l => l.month === currentMonth && l.year === displayYear), active = new Set(entries.map(l => l.card));
    Object.keys(appData.cardBalances || {}).forEach(bk => { let p = bk.split('_'); if (p.length === 3 && parseInt(p[0]) === displayYear && parseInt(p[1]) === currentMonth) active.add(p[2]); });
    let allPaid = active.size > 0 && Array.from(active).every(c => appData.cardPaid[`${displayYear}_${currentMonth}_${c}`]);
    let ci = curData().variable.find(i => i.name === '💳 卡數'); if (ci) ci.isPaid = allPaid;
    saveToStorage(); renderLists(); openTransferOverview();
    if (allPaid && appData.cardPaid[k]) showToast('✅ 本月所有卡數已找清！');
};
window.openTransferOverview = function() {
    let md = curData(); if (!md) return customAlert("無今個月資料！");
    const getVal = kws => {
        let t = 'fixed', it = md.fixed.find(i => kws.some(k => i.name.toLowerCase().includes(k.toLowerCase())));
        if (!it) { t = 'variable'; it = md.variable.find(i => kws.some(k => i.name.toLowerCase().includes(k.toLowerCase()))); }
        return it ? { name: escapeHTML(it.name.replace(/\s*\(\d+\/\d+\)$/, '').trim()), amt: parseCalculatedValue(it.amount), type: t, id: it.id, isPaid: !!it.isPaid } : { name: kws[0], amt: 0, type: null, id: null, isPaid: false };
    };
    let vs = md.variable.find(i => i.name.includes('🐷 草錢') && !i.name.includes('保險') && !i.name.includes('LD'));
    let vObj = vs ? { name: escapeHTML(vs.name.replace(/\s*\(\d+\/\d+\)$/, '').trim()), amt: parseCalculatedValue(vs.amount), type: 'variable', id: vs.id, isPaid: !!vs.isPaid } : { name: '🐷 普通草錢', amt: 0, id: null };
    let fIns = getVal(['保險草錢']), fMort = getVal(['18C 供樓', '730']), fFacial = getVal(['Facial']), fLash = getVal(['Lash']), fLd = getVal(['LD 草錢', 'LD草錢']), fLoan = getVal(['Grand loan', 'Grand lone']);
    let mEntries = appData.ledger.filter(l => l.month === currentMonth && l.year === displayYear), cGroups = {};
    mEntries.forEach(l => { if (!cGroups[l.card]) cGroups[l.card] = []; cGroups[l.card].push(l); });
    Object.keys(appData.cardBalances || {}).forEach(k => { let p = k.split('_'); if (p.length === 3 && parseInt(p[0]) === displayYear && parseInt(p[1]) === currentMonth && !cGroups[p[2]]) cGroups[p[2]] = []; });
    let cardsList = [], cardsTotal = 0;
    Object.keys(cGroups).forEach(cName => {
        let ms = cGroups[cName].reduce((s, l) => s + l.amount, 0), bal = appData.cardBalances[`${displayYear}_${currentMonth}_${cName}`], tot = bal !== undefined ? bal : ms;
        if (tot > 0) { let al = appData.cardAliases && appData.cardAliases[cName] ? appData.cardAliases[cName].toUpperCase() : cName.substring(0, 4).toUpperCase(); cardsList.push({ cardName: cName, name: `💳 ${al}`, amt: tot, isPaid: !!(appData.cardPaid && appData.cardPaid[`${displayYear}_${currentMonth}_${cName}`]) }); cardsTotal += tot; }
    });
    const rItem = o => o.amt === 0 ? '' : `<label style="display:flex; align-items:center; justify-content:space-between; font-size:13px; color:#5a4b41; padding:6px 0; border-bottom:1px dashed #f0ebe6; cursor:pointer; ${o.isPaid?'opacity:0.45; text-decoration:line-through;':''}"><div style="display:flex; align-items:center; flex:1; min-width:0;">${o.id?`<input type="checkbox" ${o.isPaid?'checked':''} style="width:16px; height:16px; margin:0 8px 0 0; accent-color:#6B8E75;" onchange="toggleOverviewItemPaid('${o.type}','${o.id}')">`:''}<span>${o.name}</span></div><span class="tabular" style="font-weight:800;">$${formatNumberWithComma(o.amt)}</span></label>`;
    const rCard = c => `<label style="display:flex; align-items:center; justify-content:space-between; font-size:13px; color:#5a4b41; padding:6px 0; border-bottom:1px dashed #f0ebe6; cursor:pointer; ${c.isPaid?'opacity:0.45; text-decoration:line-through;':''}"><div style="display:flex; align-items:center; flex:1;"><input type="checkbox" ${c.isPaid?'checked':''} style="width:16px; height:16px; margin:0 8px 0 0; accent-color:#6B8E75;" onchange="toggleOverviewCardPaid('${escapeHTML(c.cardName)}')"><span>${c.name}</span></div><span class="tabular" style="font-weight:800;">$${formatNumberWithComma(c.amt)}</span></label>`;
    const rGrp = (t, h, tot, col) => (tot === 0 && !h) ? '' : `<div style="background:#fffdf9; border:1px solid #ebdccb; border-radius:12px; padding:12px; margin-bottom:12px;"><div style="font-size:14px; font-weight:900; color:${col}; margin-bottom:6px; border-bottom:2px solid ${col}40; padding-bottom:6px;">${t}</div><div style="margin-bottom:8px;">${h}</div><div style="display:flex; justify-content:space-between; font-size:15px; font-weight:900; color:#5a4b41; background:#f4eee3; padding:8px 12px; border-radius:8px;"><span>Total</span><span class="tabular" style="color:${col};">$${formatNumberWithComma(tot)}</span></div></div>`;
    showModal(`<div class="modal-title" style="margin-bottom:4px;">🏦 轉帳 Overview</div><p style="text-align:center; font-size:12px; font-weight:800; color:#8a7c72; margin-bottom:16px;">${displayYear} 年 ${monthNames[currentMonth-1]} 出糧 Checklist (一剔同步主頁)</p><div style="flex:1; overflow-y:auto; padding:2px; margin-bottom:16px;">${rGrp('🏦 轉去 HSBC One (儲蓄)', rItem(vObj)+rItem(fIns), vObj.amt+fIns.amt, '#527a5d')}${rGrp('🏠 轉去 730 (供樓)', rItem(fMort), fMort.amt, '#d07746')}${rGrp('💳 找卡數 (各卡獨立)', cardsList.map(rCard).join(''), cardsTotal, '#b84a4a')}${rGrp('🔒 必須留喺主戶口 (自動扣帳)', rItem(fFacial)+rItem(fLash)+rItem(fLd)+rItem(fLoan), fFacial.amt+fLash.amt+fLd.amt+fLoan.amt, '#7a6a5e')}</div><div class="modal-2x2-grid"><button class="modal-2x2-btn btn-earth-close" style="grid-column:span 2;" onclick="closeModal()">關閉</button></div>`);
};

// ================= 🧹 自動結轉清理舊月份 =================
window.pruneOldMonths = function(silent = true) {
    if (!appData.settings || !appData.settings.activeYear || !appData.settings.activeMonth) return false;
    let minKeepAbs = (appData.settings.activeYear * 12 + appData.settings.activeMonth) - 1, changed = false;
    Object.keys(appData.years || {}).forEach(yStr => {
        let y = parseInt(yStr);
        Object.keys(appData.years[y] || {}).forEach(mStr => {
            let m = parseInt(mStr), abs = y * 12 + m;
            if (abs >= minKeepAbs) return;
            let md = appData.years[y][m];
            if (md) {
                let dLbl = `${monthNames[m-1]} ${y}`, iso = `${y}-${String(m).padStart(2,'0')}-28`;
                (appData.vaults || []).forEach(v => {
                    if (v.status === 'closed') return; if (!v.history) v.history = [];
                    ['income', 'variable', 'fixed'].forEach(t => (md[t] || []).forEach(item => {
                        let amt = parseCalculatedValue(item.amount); if (amt === 0) return;
                        let cn = item.name.replace(/\s*\(\d+\/\d+\)$/, '').trim();
                        let byN = v.linkedItemName && cn.includes(v.linkedItemName), byI = item.vaultId === v.id;
                        if ((byN || byI) && !(v.ignoredMonths && v.ignoredMonths.includes(`${y}_${m}_${item.id}`))) {
                            v.history.push({ id: 'cf_' + generateId(), date: dLbl, amt: (byI && item.vaultAction === 'deduct') ? -Math.abs(amt) : Math.abs(amt), note: `結轉: ${item.name}`, isIgnored: false });
                        }
                    }));
                });
                (appData.projects || []).forEach(proj => {
                    if (!proj.isSynced || abs < (proj.startYear||2000)*12+(proj.startMonth||1)) return;
                    let bn = proj.name.replace('草錢project:', '').trim(); if (!proj.history) proj.history = [];
                    ['variable', 'fixed'].forEach(t => (md[t] || []).forEach(item => {
                        if (item.name.replace(/\s*\(\d+\/\d+\)$/, '').replace('草錢project:', '').trim() === bn) { let a = parseCalculatedValue(item.amount); if (a > 0) proj.history.push({ id: 'cf_' + generateId(), date: iso, amount: a }); }
                    }));
                });
                delete appData.years[y][m]; changed = true;
            }
        });
        if (Object.keys(appData.years[y]).length === 0) delete appData.years[y];
    });
    if (appData.ledger) { let l0 = appData.ledger.length; appData.ledger = appData.ledger.filter(l => (l.year * 12 + l.month) >= minKeepAbs); if (appData.ledger.length !== l0) changed = true; }
    ['cardBalances', 'cardPaid', 'deficitChecked'].forEach(dk => {
        if (!appData[dk]) return;
        Object.keys(appData[dk]).forEach(k => { let p = k.split('_'); if (!isNaN(parseInt(p[0])) && !isNaN(parseInt(p[1])) && (parseInt(p[0])*12+parseInt(p[1])) < minKeepAbs) { delete appData[dk][k]; changed = true; } });
    });
    Object.keys(wealthData.years || {}).forEach(yStr => {
        let y = parseInt(yStr);
        Object.keys((wealthData.years[y] && wealthData.years[y].months) || {}).forEach(mStr => { if ((y*12+parseInt(mStr)) < minKeepAbs) { delete wealthData.years[y].months[parseInt(mStr)]; changed = true; } });
    });
    if (changed && !silent) showToast('🧹 已自動結轉並清理舊月份');
    return changed;
};

// ================= 頂部 Pills & View 切換 =================
function createPills(containerId, activeYear, activeMonth, onClickCb) {
    const c = document.getElementById(containerId); c.innerHTML = '';
    let baseY = (appData.settings && appData.settings.activeYear) ? appData.settings.activeYear : realCurrentYear;
    let baseM = (appData.settings && appData.settings.activeMonth) ? appData.settings.activeMonth : realCurrentMonth;
    let minKeepAbs = (baseY * 12 + baseM) - 1, maxShowAbs = Math.max(realCurrentYear + 1, baseY + 1) * 12 + 12;
    for (let abs = minKeepAbs; abs <= maxShowAbs; abs++) {
        let y = Math.floor((abs - 1) / 12), m = (abs - 1) % 12 + 1;
        const btn = document.createElement('button');
        btn.className = `month-pill ${(y === activeYear && m === activeMonth) ? 'active' : ''}`;
        let marker = (y === realCurrentYear && m === realCurrentMonth) ? `<span style="font-weight:900; color:#c94a4a;">•</span> ` : '';
        let lbl = (m === 1 || abs === minKeepAbs) ? `<span style="font-size:10px; color:#a3968e; margin-right:2px;">${y}</span>${monthNames[m-1]}` : monthNames[m-1];
        btn.innerHTML = `${marker}${lbl}`;
        btn.onclick = () => onClickCb(y, m, btn);
        c.appendChild(btn);
    }
    setTimeout(() => { let a = c.querySelector('.active'); if (a) a.scrollIntoView({ behavior: 'auto', block: 'nearest', inline: 'center' }); }, 50);
}
function scrollToActivePills() { setTimeout(() => document.querySelectorAll('.month-scroll-container').forEach(c => { let a = c.querySelector('.active'); if (a) a.scrollIntoView({ behavior: 'auto', block: 'nearest', inline: 'center' }); }), 50); }
function renderAllHeaders() {
    document.getElementById('year-budget').innerText = displayYear;
    document.getElementById('year-savings').innerText = wealthData.asAtYear;
    document.getElementById('year-wishlist').innerText = wlAsAtYear;
    createPills('pills-budget', displayYear, currentMonth, (y, m, b) => { displayYear = y; currentMonth = m; saveToStorage(); initYear(y); switchView('budget'); b.scrollIntoView({ behavior: 'smooth', inline: 'center' }); });
    createPills('pills-savings', wealthData.asAtYear, wealthData.asAtMonth, (y, m, b) => { wealthData.asAtYear = y; wealthData.asAtMonth = m; wlAsAtYear = y; wlAsAtMonth = m; saveToStorage(); renderAllViews(); b.scrollIntoView({ behavior: 'smooth', inline: 'center' }); });
    createPills('pills-wishlist', wlAsAtYear, wlAsAtMonth, (y, m, b) => { wlAsAtYear = y; wlAsAtMonth = m; wealthData.asAtYear = y; wealthData.asAtMonth = m; renderAllViews(); b.scrollIntoView({ behavior: 'smooth', inline: 'center' }); });
}
window.jumpToToday = function(mode) {
    takeSnapshot();
    if (mode === 'budget') { displayYear = defaultYear; currentMonth = defaultMonth; initYear(displayYear); switchView('budget'); }
    else { wealthData.asAtYear = defaultYear; wealthData.asAtMonth = defaultMonth; wlAsAtYear = defaultYear; wlAsAtMonth = defaultMonth; saveToStorage(); renderAllViews(); }
};
window.openGoToModal = function(mode) {
    let curY = mode==='budget'?displayYear:(mode==='savings'?wealthData.asAtYear:wlAsAtYear), curM = mode==='budget'?currentMonth:(mode==='savings'?wealthData.asAtMonth:wlAsAtMonth);
    let baseY = (appData.settings && appData.settings.activeYear) ? appData.settings.activeYear : realCurrentYear, baseM = (appData.settings && appData.settings.activeMonth) ? appData.settings.activeMonth : realCurrentMonth;
    let minAbs = Math.min((baseY * 12 + baseM) - 1, curY * 12 + curM), maxAbs = Math.max(realCurrentYear + 1, baseY + 1) * 12 + 12, ymOpts = '';
    for (let abs = minAbs; abs <= maxAbs; abs++) { let y = Math.floor((abs-1)/12), m = (abs-1)%12+1; ymOpts += `<option value="${y}_${m}" ${(y===curY&&m===curM)?'selected':''}>${monthNames[m-1]} ${y}</option>`; }
    showModal(`<div class="modal-title" style="margin-bottom:16px;">🔍 Go To</div><div style="margin-bottom:20px;"><select id="gotoYM" style="width:100%; text-align:center;">${ymOpts}</select></div><div class="modal-2x2-grid" style="margin-top:0;"><button class="modal-2x2-btn btn-earth-close" onclick="closeModal()">取消</button><button class="modal-2x2-btn btn-earth-primary" onclick="execGoTo('${mode}')">🚀 跳轉</button></div>`);
};
window.execGoTo = function(mode) {
    let [y, m] = document.getElementById('gotoYM').value.split('_').map(Number);
    if (mode === 'budget') { displayYear = y; currentMonth = m; saveToStorage(); initYear(y); switchView('budget'); }
    else if (mode === 'savings') { wealthData.asAtYear = y; wealthData.asAtMonth = m; saveToStorage(); renderAllViews(); }
    else { wlAsAtYear = y; wlAsAtMonth = m; renderAllViews(); }
    closeModal();
};
window.switchView = function(view) {
    currentView = view;
    ['budget', 'savings', 'wishlist'].forEach(v => {
        document.getElementById(v + 'View').style.display = v === view ? 'flex' : 'none';
        document.getElementById('header-' + v).classList.toggle('active-header', v === view);
        document.getElementById('nav' + v.charAt(0).toUpperCase() + v.slice(1)).classList.toggle('active', v === view);
    });
    document.getElementById('fabLedger').style.display = view === 'budget' ? 'flex' : 'none';
    if (view === 'wishlist') setWishlistFilter(savingsFilter);
    renderAllViews(); scrollToActivePills();
    if (view === 'savings') setTimeout(() => { let n = document.querySelector('#savingsTimelineContainer .timeline-dot.current'); if (n) n.scrollIntoView({ behavior: 'smooth', block: 'center' }); }, 100);
};
function renderAllViews() { renderAllHeaders(); if (currentView === 'budget') { updateAutoCardSum(); renderLists(); } else if (currentView === 'savings') renderSavingsView(); else if (currentView === 'wishlist') renderWishlistView(); }
window.onPageRender = renderAllViews;

// ================= 💳 卡數 Ledger =================
function updateAutoCardSum() {
    if (!appData.ledger) appData.ledger = []; if (!appData.cardBalances) appData.cardBalances = {};
    for (let y in appData.years) for (let m = 1; m <= 12; m++) {
        if (!appData.years[y][m]) continue;
        let mEntries = appData.ledger.filter(l => l.month === m && l.year === parseInt(y)), cg = {};
        mEntries.forEach(l => { if (!cg[l.card]) cg[l.card] = []; cg[l.card].push(l); });
        Object.keys(appData.cardBalances).forEach(k => { let p = k.split('_'); if (p.length === 3 && parseInt(p[0]) === parseInt(y) && parseInt(p[1]) === m && !cg[p[2]]) cg[p[2]] = []; });
        let mTotal = 0;
        Object.keys(cg).forEach(c => { let ms = cg[c].reduce((s, l) => s + l.amount, 0), bal = appData.cardBalances[`${y}_${m}_${c}`]; mTotal += (bal !== undefined && bal > ms) ? bal : ms; });
        let cItem = appData.years[y][m].variable.find(i => i.name === "💳 卡數");
        if (cItem) cItem.amount = mTotal === 0 ? "" : formatNumberWithComma(mTotal);
    }
}
window.setCardBalance = function(month, cardName, closeAfter = false) {
    let key = `${displayYear}_${month}_${cardName}`, cur = appData.cardBalances && appData.cardBalances[key] !== undefined ? appData.cardBalances[key] : "";
    customPrompt(`「${cardName}」結單總額：`, cur, val => {
        if (val === null) return; let p = getValidNumber(val); if (p === null) return customAlert("請輸入有效數字！");
        if (!appData.cardBalances) appData.cardBalances = {};
        if (p === 0 && val.trim() === "") delete appData.cardBalances[key]; else appData.cardBalances[key] = p;
        takeSnapshot(); saveToStorage(); updateAutoCardSum();
        if (closeAfter) closeModal(); else { openLedgerStatement(); renderLists(); showToast('📝 Balance 已更新'); }
    });
};
window.ldgMonthLocked = false;
window.setLedgerYM = function(y, m) { let s = document.getElementById('ldgYM'); if (!s) return; let v = `${y}_${m}`; if (!Array.from(s.options).some(o => o.value === v)) s.add(new Option(`${monthNames[m-1]} ${y}`, v)); s.value = v; };
window.shiftLedgerYM = function(d) {
    let s = document.getElementById('ldgYM'); if (!s || !s.value) return;
    let [y, m] = s.value.split('_').map(Number), abs = y * 12 + m + d;
    if (window.ldgMinAbs && abs < window.ldgMinAbs) return;
    window.ldgMonthLocked = true; setLedgerYM(Math.floor((abs - 1) / 12), (abs - 1) % 12 + 1);
};
window.recalcLedgerCycle = function() {
    if (window.ldgMonthLocked) return;
    let rd = document.getElementById('ldgDate').value, card = document.getElementById('ldgCard').value; if (!rd || !card) return;
    let d = new Date(rd); if (isNaN(d)) return;
    let m = d.getMonth() + 2, y = d.getFullYear(); if (m > 12) { m -= 12; y++; }
    if (appData.cardSettings && appData.cardSettings[card] && appData.cardSettings[card].cutoff && d.getDate() > parseInt(appData.cardSettings[card].cutoff)) { m++; if (m > 12) { m -= 12; y++; } }
    if (appData.settings && appData.settings.activeYear && (y * 12 + m) < (appData.settings.activeYear * 12 + appData.settings.activeMonth)) { y = appData.settings.activeYear; m = appData.settings.activeMonth; }
    setLedgerYM(y, m);
};
window.handleLedgerDateChange = function(v) { document.getElementById('ldgDateText').innerText = formatDateStr(v); recalcLedgerCycle(); };
window.applySmartLedgerInput = function(val) {
    let p = parseLedgerSmartInput(val);
    if (p.amt !== null) { document.getElementById('ldgAmt').value = formatNumberWithComma(p.amt); document.getElementById('ldgName').value = applyAutoEmoji(p.name); }
    else document.getElementById('ldgName').value = applyAutoEmoji(val);
    if (p.card) { document.getElementById('ldgCard').value = p.card; recalcLedgerCycle(); }
};
window.selectLedgerCard = function(c) {
    document.getElementById('ldgCard').value = c;
    document.querySelectorAll('.ldg-card-pill').forEach(el => { el.style.background = '#f4eee3'; el.style.color = '#8a7c72'; });
    let act = document.getElementById('ldg-pill-' + c.replace(/\s+/g, ''));
    if (act) { act.style.background = '#5a4b41'; act.style.color = '#ffffff'; }
    recalcLedgerCycle();
};
window.handleLdgNameSearch = function(val) {
    let kw = val.trim().toLowerCase(), box = document.getElementById('ldgNameSuggestions');
    if (!kw) { box.style.display = 'none'; return; }
    if (kw.includes('hktv')) { let t = appData.cards.find(c => c.toLowerCase().includes('mox')); if (t) selectLedgerCard(t); }
    else if (kw.includes('tb') || kw.includes('淘寶')) { let t = appData.cards.find(c => c.toLowerCase().includes('boc')); if (t) selectLedgerCard(t); }
    let matches = [], seen = new Set();
    for (let i = appData.ledger.length - 1; i >= 0; i--) { let l = appData.ledger[i]; if (l.name.toLowerCase().includes(kw) && !seen.has(l.name)) { seen.add(l.name); matches.push(l); } }
    if (matches.length > 0) {
        box.innerHTML = matches.slice(0, 4).map(m => {
            let al = appData.cardAliases[m.card] ? appData.cardAliases[m.card].toUpperCase() : m.card.substring(0, 4).toUpperCase();
            return `<div style="padding:10px 12px; font-size:13px; font-weight:700; color:#5a4b41; border-bottom:1px solid #f0ebe6; cursor:pointer; display:flex; justify-content:space-between; align-items:center; background:#fffdf9;" onclick="applyLdgSuggestion('${escapeHTML(m.name)}','${escapeHTML(m.card)}')"><span style="flex:1;">${escapeHTML(m.name)}</span><span style="font-size:10px; color:#8a7c72; background:#f4eee3; padding:2px 6px; border-radius:6px; font-weight:800;">${escapeHTML(al)}</span></div>`;
        }).join('');
        box.style.display = 'flex';
    } else box.style.display = 'none';
};
window.applyLdgSuggestion = function(name, card) { document.getElementById('ldgName').value = name; document.getElementById('ldgNameSuggestions').style.display = 'none'; if (card) selectLedgerCard(card); };
window.openAddLedgerModal = function(fromStatement = false, editId = null) {
    isReturningToStatement = fromStatement; editingLedgerId = editId;
    let today = new Date(), iso = `${today.getFullYear()}-${String(today.getMonth()+1).padStart(2,'0')}-${String(today.getDate()).padStart(2,'0')}`;
    let preY = fromStatement ? displayYear : (appData.settings.activeYear || realCurrentYear), preM = fromStatement ? currentMonth : (appData.settings.activeMonth || realCurrentMonth);
    let defCard = appData.defaultCard || (appData.cards && appData.cards[0]) || '', preName = "", preAmt = "", preRemark = "";
    window.ldgMonthLocked = !!(editId || fromStatement);
    if (editId) { let it = appData.ledger.find(l => l.id === editId); if (it) { iso = it.isoDate || iso; preM = it.month; preY = it.year || realCurrentYear; defCard = it.card; preName = it.name; preAmt = formatNumberWithComma(it.amount); preRemark = it.remark || ""; } }
    let actY = appData.settings.activeYear || realCurrentYear, actM = appData.settings.activeMonth || realCurrentMonth;
    let minAbs = Math.min(actY * 12 + actM, preY * 12 + preM), maxAbs = Math.max(realCurrentYear + 1, actY + 1, preY) * 12 + 12; window.ldgMinAbs = minAbs;
    let ymOpts = ''; for (let abs = minAbs; abs <= maxAbs; abs++) { let y = Math.floor((abs-1)/12), m = (abs-1)%12+1; ymOpts += `<option value="${y}_${m}" ${(y===preY&&m===preM)?'selected':''}>${monthNames[m-1]} ${y}</option>`; }
    let cPills = (appData.cards || []).map(c => { let al = appData.cardAliases && appData.cardAliases[c] ? appData.cardAliases[c].toUpperCase() : c.substring(0, 4).toUpperCase(); return `<button class="ldg-card-pill" id="ldg-pill-${escapeHTML(c.replace(/\s+/g,''))}" style="padding:8px 4px; background:#f4eee3; color:#8a7c72; border:none; border-radius:8px; font-size:12px; font-weight:800; cursor:pointer; flex:1 1 20%;" onclick="selectLedgerCard('${escapeHTML(c)}')">${escapeHTML(al)}</button>`; }).join('');
    showModal(`<div class="modal-title">💳 Record 卡數</div>
        <div style="position:relative; border:1px solid #ebdccb; border-radius:8px; background:#fffdf9; display:flex; align-items:center; justify-content:center; height:36px; margin-bottom:12px;"><span id="ldgDateText" style="font-size:13px; font-weight:800; color:#5a4b41;">${formatDateStr(iso)}</span><input type="date" id="ldgDate" value="${iso}" style="position:absolute; inset:0; opacity:0; cursor:pointer;" onchange="handleLedgerDateChange(this.value)"></div>
        <div style="display:flex; align-items:center; gap:6px; margin-bottom:12px;"><button type="button" class="modal-btn" style="margin:0; width:40px; height:36px; padding:0; background:#f4eee3; color:#5a4b41; border:1px solid #ebdccb;" onclick="shiftLedgerYM(-1)">◀</button><select id="ldgYM" style="flex:1; text-align:center;" onchange="window.ldgMonthLocked=true;">${ymOpts}</select><button type="button" class="modal-btn" style="margin:0; width:40px; height:36px; padding:0; background:#f4eee3; color:#5a4b41; border:1px solid #ebdccb;" onclick="shiftLedgerYM(1)">▶</button></div>
        <label style="font-size:11px; font-weight:800; color:#8a7c72; margin-bottom:4px; display:block;">買咩？</label>
        <div style="position:relative; margin-bottom:16px;"><input type="text" id="ldgName" class="modal-input" placeholder="🔍 名稱..." value="${escapeHTML(preName)}" style="padding-right:32px;" onfocus="this.select()" oninput="handleLdgNameSearch(this.value)" autocomplete="off"><button class="emoji-btn" style="position:absolute; right:8px; top:50%; transform:translateY(-50%); color:#a3968e;" onclick="openCategoryPicker('input','ldgName')">🏷️</button><div id="ldgNameSuggestions" style="position:absolute; top:calc(100% + 4px); left:0; width:100%; z-index:100; border:1px solid #ebdccb; border-radius:8px; overflow:hidden; display:none; flex-direction:column; background:#fffdf9;"></div></div>
        <label style="font-size:11px; font-weight:800; color:#8a7c72; margin-bottom:4px; display:flex; justify-content:space-between;"><span>用邊張卡？</span><button class="btn-text" style="color:#a3968e; padding:0; font-size:11px;" onclick="openCardManagerModal()">⚙️ 設定</button></label>
        <input type="hidden" id="ldgCard" value="${escapeHTML(defCard)}"><div style="display:flex; flex-wrap:wrap; gap:6px; margin-bottom:16px;">${cPills}</div>
        <input type="text" id="ldgAmt" inputmode="none" class="modal-input tabular" placeholder="$ 金額..." value="${preAmt}" style="margin-bottom:4px;" onfocus="this.select()"><div id="ldgErr" class="error-msg-inline" style="margin-bottom:12px;"></div>
        <input type="text" id="ldgRemark" class="modal-input" placeholder="備註 (Optional)..." value="${escapeHTML(preRemark)}" style="margin-bottom:12px; background:#fffdf9;" onfocus="this.select()">
        <div class="modal-2x2-grid"><button class="modal-2x2-btn btn-earth-primary" style="background:#f4eee3;" onclick="openGlobalSetBalanceModal(${fromStatement})">📝 入 Balance</button><button class="modal-2x2-btn btn-earth-primary" onclick="execAddLedger()">${editId?'💾 儲存':'➕ 記低'}</button></div>`);
    setTimeout(() => selectLedgerCard(defCard), 50);
};
window.execAddLedger = function() {
    applySmartLedgerInput(document.getElementById('ldgName').value);
    let rd = document.getElementById('ldgDate').value; if (!rd) return customAlert("請選擇日期！");
    let [y, m] = document.getElementById('ldgYM').value.split('_').map(Number), name = document.getElementById('ldgName').value.trim(), card = document.getElementById('ldgCard').value, amt = document.getElementById('ldgAmt').value, rem = document.getElementById('ldgRemark').value.trim();
    if (!name || !amt) return customAlert("請輸入買咗咩同幾錢！");
    let num = getValidNumber(amt, 'ldgErr'); if (num === null || num <= 0) return customAlert("請輸入有效金額！");
    takeSnapshot(); initYear(y);
    if (editingLedgerId) { let e = appData.ledger.find(l => l.id === editingLedgerId); if (e) Object.assign(e, { isoDate: rd, date: formatDateStr(rd), month: m, year: y, name, card, amount: num, remark: rem }); editingLedgerId = null; saveToStorage(); updateAutoCardSum(); renderLists(); closeModal(); showToast('💾 成功儲存'); return; }
    appData.ledger.push({ id: generateId(), isoDate: rd, date: formatDateStr(rd), month: m, year: y, name, card, amount: num, remark: rem });
    saveToStorage(); updateAutoCardSum(); renderLists(); isReturningToStatement = false; closeModal(); closeAlertModal(); showToast('💳 記低咗！');
};
window.openGlobalSetBalanceModal = function(fromStatement = false) {
    isReturningToStatement = fromStatement;
    showModal(`<div class="modal-title">📝 入卡數 Balance</div><p style="text-align:center; font-size:13px; color:#8a7c72; margin-bottom:16px;">${displayYear} 年 ${monthNames[currentMonth-1]}</p><div style="font-size:12px; font-weight:800; color:#a3968e; margin-bottom:8px;">📊 現有卡數 / Balance</div><div id="gsbDashboard" style="margin-bottom:16px;"></div><div style="font-size:12px; font-weight:800; color:#a3968e; margin-bottom:8px;">➕ 其他信用卡</div><div id="gsbPills" style="margin-bottom:24px; display:flex; flex-wrap:wrap; gap:8px;"></div><div style="background:#fcfaf4; border:1px solid #ebdccb; padding:12px; border-radius:12px; margin-bottom:16px;"><div style="font-size:13px; font-weight:800; color:#5a4b41; margin-bottom:8px;">📍 目前選取: <span id="gsbSelectedLabel" style="color:#d07746;">請選擇上面信用卡</span></div><input type="hidden" id="gsbCard" value=""><input type="text" inputmode="decimal" id="gsbAmt" class="modal-input tabular" placeholder="輸入 Balance..." style="margin-bottom:8px; font-size:16px;" disabled><div id="gsbErr" class="error-msg-inline" style="margin-bottom:8px;"></div><div style="display:flex; gap:8px;"><button class="modal-btn" style="margin:0; flex:1; background:#fcf0f0; color:#c94a4a; opacity:0.5;" onclick="clearGSBBalance()" id="gsbClearBtn" disabled>🗑️ 清除紀錄</button><button class="modal-btn btn-earth-primary" style="margin:0; flex:1; opacity:0.5;" onclick="execGlobalSetBalance()" id="gsbSaveBtn" disabled>✅ 儲存</button></div></div><div class="modal-2x2-grid"><button class="modal-2x2-btn btn-earth-close" style="grid-column:span 2;" onclick="${fromStatement?'openLedgerStatement()':'openAddLedgerModal()'}">返回</button></div>`);
    renderGSBDashboard();
};
window.clearGSBBalance = function() { document.getElementById('gsbAmt').value = ''; execGlobalSetBalance(); };
window.renderGSBDashboard = function() {
    let entries = appData.ledger.filter(l => l.month === currentMonth && l.year === displayYear), cg = {};
    entries.forEach(l => cg[l.card] = (cg[l.card] || 0) + l.amount);
    let active = [], inactive = [];
    (appData.cards || []).forEach(c => { if ((appData.cardBalances && appData.cardBalances[`${displayYear}_${currentMonth}_${c}`] !== undefined) || cg[c]) active.push(c); else inactive.push(c); });
    document.getElementById('gsbDashboard').innerHTML = active.length ? active.map(c => {
        let bal = appData.cardBalances[`${displayYear}_${currentMonth}_${c}`], spent = cg[c] || 0;
        return `<div class="gsb-card-item" id="gsb-card-${escapeHTML(c.replace(/\s+/g,''))}" style="display:flex; justify-content:space-between; align-items:center; padding:8px 12px; background:#fffdf9; border:1px solid #ebdccb; border-radius:8px; margin-bottom:8px; cursor:pointer;" onclick="selectGSBCard('${escapeHTML(c)}')"><div><span style="font-size:13px; font-weight:800; color:#5a4b41;">💳 ${escapeHTML(c)}</span><div style="font-size:11px; color:#8a7c72;">${spent>0?'已記帳: $'+formatNumberWithComma(spent):'未有記帳'}</div></div><div style="text-align:right;">${bal===undefined?'<div style="color:#a3968e; font-size:12px; font-weight:800;">未入 Balance</div>':'<div class="tabular" style="color:#b84a4a; font-weight:900;">Bal: $'+formatNumberWithComma(bal)+'</div>'}</div></div>`;
    }).join('') : '<div class="empty-state" style="min-height:60px;">尚無紀錄</div>';
    document.getElementById('gsbPills').innerHTML = inactive.length ? inactive.map(c => { let al = appData.cardAliases[c] ? appData.cardAliases[c].toUpperCase() : c.substring(0, 4); return `<button class="gsb-pill-item" id="gsb-pill-${escapeHTML(c.replace(/\s+/g,''))}" style="padding:6px 12px; background:#f4eee3; color:#8a7c72; border:1px solid transparent; border-radius:20px; font-size:12px; font-weight:800; cursor:pointer;" onclick="selectGSBCard('${escapeHTML(c)}')">${escapeHTML(al)}</button>`; }).join('') : '<div style="font-size:11px; color:#a3968e;">無其他卡</div>';
};
window.selectGSBCard = function(c, autoOpen = true) {
    document.getElementById('gsbCard').value = c; document.getElementById('gsbSelectedLabel').innerText = c;
    let inp = document.getElementById('gsbAmt'), sb = document.getElementById('gsbSaveBtn'), cb = document.getElementById('gsbClearBtn');
    inp.disabled = false; sb.disabled = false; sb.style.opacity = '1'; cb.disabled = false; cb.style.opacity = '1';
    let val = appData.cardBalances[`${displayYear}_${currentMonth}_${c}`]; inp.value = val !== undefined ? formatNumberWithComma(val) : "";
    if (autoOpen) setTimeout(() => openCustomNumpad(inp), 50);
};
window.execGlobalSetBalance = function() {
    let c = document.getElementById('gsbCard').value; if (!c) return;
    let val = document.getElementById('gsbAmt').value, p = getValidNumber(val, 'gsbErr');
    if (p === null && val.trim() !== "") return customAlert("請輸入有效數字！");
    let k = `${displayYear}_${currentMonth}_${c}`;
    if (val.trim() === "") delete appData.cardBalances[k]; else appData.cardBalances[k] = p;
    takeSnapshot(); saveToStorage(); updateAutoCardSum(); renderLists(); renderGSBDashboard(); selectGSBCard(c, false);
    showToast(val.trim() === "" ? '🗑️ 已清除紀錄' : '📝 Balance 已更新');
};
window.openCardManagerModal = function() {
    if (!appData.cardSettings) appData.cardSettings = {};
    let cHtml = (appData.cards || []).map((c, i) => `<div class="card-item-line" data-card="${escapeHTML(c)}" style="display:flex; justify-content:space-between; align-items:center; background:#fcfaf4; padding:6px 10px; border-radius:8px; border:1px solid #ebdccb; margin-bottom:8px;"><div style="display:flex; flex-direction:column; gap:6px; flex:1;"><div style="display:flex; align-items:center; gap:8px;"><span class="drag-handle">≡</span><span style="font-size:14px; font-weight:800;">${escapeHTML(c)}</span><input type="text" value="${escapeHTML(appData.cardAliases[c]||'')}" placeholder="Alias" style="font-size:11px; padding:2px 6px; border:1px solid #ebdccb; border-radius:4px; width:50px; text-align:center;" onchange="updateCardAlias('${c}',this.value)"></div><div style="display:flex; align-items:center; gap:6px; padding-left:24px;"><span style="font-size:11px; color:#a3968e;">✂️ 截數:</span><input type="number" min="1" max="31" value="${(appData.cardSettings[c]||{}).cutoff||''}" style="font-size:11px; padding:2px 4px; border:1px solid #ebdccb; border-radius:4px; width:40px; text-align:center;" onchange="updateCardSettings('${c}','cutoff',this.value)"><span style="font-size:11px; color:#a3968e;">💰 找數:</span><input type="number" min="1" max="31" value="${(appData.cardSettings[c]||{}).due||''}" style="font-size:11px; padding:2px 4px; border:1px solid #ebdccb; border-radius:4px; width:40px; text-align:center;" onchange="updateCardSettings('${c}','due',this.value)"></div></div><div style="display:flex; gap:8px;"><button class="emoji-btn" onclick="setDefaultCard('${c}')">${c===appData.defaultCard?'⭐':'☆'}</button><button class="emoji-btn" style="color:#c94a4a;" onclick="deleteCard(${i})">🗑️</button></div></div>`).join('');
    showModal(`<div class="modal-title">💳 管理信用卡</div><div id="cardListContainer" style="flex:1; overflow-y:auto; margin-bottom:16px;">${cHtml}</div><div style="display:flex; gap:8px; margin-bottom:16px;"><input type="text" id="newCardName" class="modal-input" placeholder="新卡名..." style="flex:1;"><button class="modal-2x2-btn btn-earth-primary" style="width:auto; padding:6px 14px;" onclick="addCard()">➕</button></div><button class="modal-btn btn-earth-close" style="margin:0;" onclick="openAddLedgerModal()">返回</button>`);
};
window.updateCardAlias = function(c, a) { takeSnapshot(); appData.cardAliases[c] = a.trim().toLowerCase(); saveToStorage(); };
window.updateCardSettings = function(c, f, v) { takeSnapshot(); if (!appData.cardSettings) appData.cardSettings = {}; if (!appData.cardSettings[c]) appData.cardSettings[c] = {}; appData.cardSettings[c][f] = v; saveToStorage(); };
window.addCard = function() { let v = document.getElementById('newCardName').value.trim(); if (!v) return; takeSnapshot(); appData.cards.push(v); saveToStorage(); openCardManagerModal(); };
window.deleteCard = function(i) { customConfirm(`確定刪除「${escapeHTML(appData.cards[i])}」？`, () => { takeSnapshot(); appData.cards.splice(i, 1); saveToStorage(); openCardManagerModal(); }); };
window.setDefaultCard = function(c) { takeSnapshot(); appData.defaultCard = c; saveToStorage(); openCardManagerModal(); };
window.toggleLedgerCard = function(c) { collapsedLedgerCards[c] = !collapsedLedgerCards[c]; openLedgerStatement(); };
window.openLedgerActionSheet = function(id) { showAlertModal(`<div style="display:flex; flex-direction:column; gap:8px;"><button class="modal-btn" style="background:#e8f0ea; color:#6B8E75; margin:0;" onclick="closeAlertModal(); openAddLedgerModal(true,'${id}');">✏️ 編輯項目</button><button class="modal-btn" style="background:#fcf0f0; color:#c94a4a; margin:0;" onclick="closeAlertModal(); deleteLedgerEntry('${id}');">🗑️ 刪除項目</button><button class="modal-btn btn-earth-close" style="margin-top:8px;" onclick="closeAlertModal()">取消</button></div>`); };
window.deleteLedgerEntry = function(id) { customConfirm('確定刪除此卡數紀錄？', () => { takeSnapshot(); appData.ledger = appData.ledger.filter(l => l.id !== id); saveToStorage(); updateAutoCardSum(); openLedgerStatement(); renderLists(); showToast('🗑️ 已刪除'); }); };
window.openLedgerStatement = function() {
    let mEntries = appData.ledger.filter(l => l.month === currentMonth && l.year === displayYear), contentHtml = '', overallTotal = 0, cGroups = {}, unallocList = [];
    mEntries.forEach(l => { if (!cGroups[l.card]) cGroups[l.card] = []; cGroups[l.card].push(l); });
    Object.keys(appData.cardBalances || {}).forEach(k => { let p = k.split('_'); if (p.length === 3 && parseInt(p[0]) === displayYear && parseInt(p[1]) === currentMonth && !cGroups[p[2]]) cGroups[p[2]] = []; });
    Object.keys(cGroups).forEach(c => { let ms = cGroups[c].reduce((s, l) => s + l.amount, 0), bal = appData.cardBalances[`${displayYear}_${currentMonth}_${c}`]; if (bal !== undefined) { overallTotal += bal; if (Math.abs(bal - ms) > 0.01) unallocList.push({ card: c, amt: bal - ms }); } else overallTotal += ms; });
    const rItem = (l, showTag) => {
        let al = appData.cardAliases[l.card] ? appData.cardAliases[l.card].toUpperCase() : l.card.substring(0, 4).toUpperCase();
        return `<div style="display:grid; grid-template-columns:${showTag?'45px 1fr 75px 24px 85px':'45px 1fr 24px 85px'}; align-items:center; padding:4px 6px; font-size:13px; gap:4px; border-bottom:1px dashed #f0ebe6;"><div style="color:#a3968e; font-size:11px;">${l.date}</div><div class="ledger-name-col" style="flex-direction:row; align-items:center;"><div style="font-weight:800; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${escapeHTML(l.name)}</div><button class="emoji-btn" style="font-size:12px; margin-left:4px; color:#a3968e;" onclick="event.stopPropagation(); openCategoryPicker('ledger','${l.id}')">🏷️</button></div>${showTag?`<div><span class="card-tag">${escapeHTML(al)}</span></div>`:''}<button class="emoji-btn" style="color:#a3968e; font-size:14px;" onclick="openLedgerActionSheet('${l.id}')">⋯</button><div class="tabular" style="font-weight:800; color:#b84a4a; text-align:right;">$${formatNumberWithComma(l.amount)}</div></div>`;
    };
    const rUnalloc = (amt, tag = '', isDate = true) => `<div style="display:grid; grid-template-columns:${isDate?'45px 1fr 75px 24px 85px':'45px 1fr 24px 85px'}; align-items:center; padding:2px 6px; font-size:13px; gap:4px; background:#fdfaf4; border-radius:4px;"><div></div><div style="color:#8a7c72; font-weight:700; font-size:11px;">Unallocated</div>${isDate?`<div><span class="card-tag" style="background:#f0ebe6; color:#8a7c72;">${tag}</span></div>`:''}<div></div><div class="tabular" style="color:#8a7c72; font-weight:800; text-align:right;">$${formatNumberWithComma(amt)}</div></div>`;
    if (ledgerViewMode === 'date') {
        contentHtml = (!mEntries.length && !unallocList.length) ? '<div class="empty-state">無紀錄</div>'
            : `<div style="margin-bottom:16px; border:1px solid #ebdccb; border-radius:12px; overflow:hidden;"><div style="background:#fcfaf4; padding:0 12px; font-weight:800; font-size:13px; color:#5a4b41; height:40px; display:flex; align-items:center; border-bottom:1px solid #ebdccb;">📅 Timeline (${monthNames[currentMonth-1]} ${displayYear})</div><div style="padding:4px; background:#fffdf9;">${mEntries.map(l => rItem(l, true)).join('')}${unallocList.map(u => rUnalloc(u.amt, escapeHTML((appData.cardAliases[u.card]||u.card.substring(0,4)).toUpperCase()), true)).join('')}</div></div>`;
    } else {
        contentHtml = !Object.keys(cGroups).length ? '<div class="empty-state">無紀錄</div>' : Object.keys(cGroups).map(cName => {
            let ms = cGroups[cName].reduce((s, l) => s + l.amount, 0), bal = appData.cardBalances[`${displayYear}_${currentMonth}_${cName}`], tot = bal !== undefined ? bal : ms, unalloc = bal !== undefined ? bal - ms : 0;
            let isPaid = !!(appData.cardPaid && appData.cardPaid[`${displayYear}_${currentMonth}_${cName}`]), isCol = collapsedLedgerCards[cName], al = appData.cardAliases[cName] ? appData.cardAliases[cName].toUpperCase() : cName.substring(0, 4).toUpperCase();
            return `<div style="margin-bottom:12px; border:1px solid #ebdccb; border-radius:12px; overflow:hidden;"><div style="background:#fcfaf4; padding:8px 12px; font-weight:800; font-size:13px; border-bottom:${isCol?'none':'1px solid #ebdccb'}; cursor:pointer; ${isPaid?'opacity:0.4; filter:grayscale(1); text-decoration:line-through;':''}" onclick="toggleLedgerCard('${cName}')"><div style="display:flex; justify-content:space-between; align-items:center;"><span style="display:flex; align-items:center;"><input type="checkbox" style="width:20px; height:20px; margin:0 8px 0 0;" ${isPaid?'checked':''} onclick="event.stopPropagation(); toggleSingleCardPaid('${cName}')"><span style="color:#a3968e; width:18px;">${isCol?'▶':'▼'}</span>💳 ${escapeHTML(al)} <button class="emoji-btn" style="margin-left:6px;" onclick="event.stopPropagation(); setCardBalance(${currentMonth},'${cName}',false)">📝</button></span><span class="tabular">Total: $${formatNumberWithComma(tot)}</span></div></div><div style="padding:4px; background:#fffdf9; display:${isCol?'none':'block'};">${cGroups[cName].map(l => rItem(l, false)).join('')}${Math.abs(unalloc)>0.01?rUnalloc(unalloc,'',false):''}</div></div>`;
        }).join('');
    }
    showModal(`<div class="modal-title" style="margin-bottom:4px;">🧾 卡數 Details</div><div class="tabular" style="text-align:center; font-size:22px; font-weight:900; color:#c94a4a; margin-bottom:12px;">$${formatNumberWithComma(overallTotal)}</div><div style="display:flex; gap:8px; margin-bottom:12px;"><button class="filter-btn ${ledgerViewMode==='date'?'active':''}" onclick="ledgerViewMode='date'; openLedgerStatement()">📅 By Time</button><button class="filter-btn ${ledgerViewMode==='card'?'active':''}" onclick="ledgerViewMode='card'; openLedgerStatement()">💳 By Card</button></div><div class="inst-tab-content-wrapper" style="margin-bottom:12px;">${contentHtml}</div><div class="modal-2x2-grid"><button class="modal-2x2-btn btn-earth-primary" style="background:#f4eee3;" onclick="openGlobalSetBalanceModal(true)">📝 入 Balance</button><button class="modal-2x2-btn btn-earth-primary" onclick="openAddLedgerModal(true)">➕ Record</button></div>`);
};
/* =========================================================
   Budget Engine (原版完整功能) — 下半部
   ========================================================= */

// ================= Category & Item 操作 =================
window.toggleCategory = function(type) { collapsedCats[type] = !collapsedCats[type]; document.getElementById('cat-' + type).classList.toggle('collapsed', collapsedCats[type]); };
window.toggleCatActions = function(type) { let el = document.getElementById('cat-actions-' + type); if (el) el.style.display = el.style.display === 'none' ? 'flex' : 'none'; };
window.toggleItemActions = function(id) { let el = document.getElementById('actions_' + id); if (el) el.style.display = el.style.display === 'none' ? 'flex' : 'none'; };
window.openProgressSettings = function() {
    showModal(`<div class="modal-title">⚙️ 防爆錶設定</div><p style="text-align:center; font-size:13px; color:#8a7c72; margin-bottom:20px;">自訂條 Bar 幾時會轉色</p><div style="font-size:14px; font-weight:800; margin-bottom:8px;">🟠 幾多 % 轉橙色警告？</div><input type="number" id="progWarn" class="modal-input tabular" value="${progressSettings.warning}" style="margin-bottom:16px;" onfocus="this.select()"><div style="font-size:14px; font-weight:800; margin-bottom:8px;">🔴 幾多 % 轉紅色赤字？</div><input type="number" id="progDanger" class="modal-input tabular" value="${progressSettings.danger}" style="margin-bottom:20px;" onfocus="this.select()"><div class="modal-2x2-grid"><button class="modal-2x2-btn btn-earth-close" onclick="closeModal()">取消</button><button class="modal-2x2-btn btn-earth-primary" onclick="saveProgressSettings()">✅ 儲存</button></div>`);
};
window.saveProgressSettings = function() { progressSettings.warning = parseInt(document.getElementById('progWarn').value) || 80; progressSettings.danger = parseInt(document.getElementById('progDanger').value) || 100; saveToStorage(); closeModal(); refreshData(); showToast('✅ 成功儲存設定'); };

function renderLists() {
    let md = curData(); if (!md) return;
    renderCategoryList('income', md.income, 'incomeList');
    renderCategoryList('variable', md.variable, 'variableList');
    renderCategoryList('fixed', md.fixed, 'fixedList');
    refreshData();
}

function refreshData() {
    let md = curData(); if (!md) return;
    let totalIncome = md.income.reduce((s, i) => s + parseCalculatedValue(i.amount), 0);
    let totalFixed = md.fixed.reduce((s, i) => (i.vaultId && i.vaultAction === 'deduct') ? s : s + parseCalculatedValue(i.amount), 0);
    let totalVariable = md.variable.reduce((s, i) => (i.vaultId && i.vaultAction === 'deduct') ? s : s + parseCalculatedValue(i.amount), 0);
    let ts = md.variable.find(i => i.name === "🐷 草錢"), actualSavings = ts ? parseCalculatedValue(ts.amount) : 0;
    let ci = md.variable.find(i => i.name === "💳 卡數"), cardTotal = ci ? parseCalculatedValue(ci.amount) : 0;
    let manualVar = Math.max(0, totalVariable - cardTotal - actualSavings);
    let remaining = totalIncome - totalFixed - totalVariable;
    let safeQuota = totalIncome - totalFixed - actualSavings, totalSpend = manualVar + cardTotal;
    let spendRatio = safeQuota > 0 ? (totalSpend / safeQuota) * 100 : 999;

    let mRatio = 0, cRatio = 0;
    if (safeQuota <= 0 || totalSpend > safeQuota) { if (totalSpend > 0) { mRatio = (manualVar / totalSpend) * 100; cRatio = (cardTotal / totalSpend) * 100; } }
    else { mRatio = (manualVar / safeQuota) * 100; cRatio = (cardTotal / safeQuota) * 100; }

    let bgState = remaining < 0 ? 'deficit' : (spendRatio >= progressSettings.warning ? 'warning' : 'normal');
    let barClass = remaining < 0 ? 'danger-bar' : (spendRatio >= progressSettings.warning ? 'warning-bar' : '');
    let barBg = document.querySelector('.progress-bar-bg');
    if (barBg) { barBg.className = `progress-bar-bg ${barClass}`; barBg.innerHTML = `<div class="progress-manual" style="width:${mRatio}%"></div><div class="progress-card" style="width:${cRatio}%"></div>`; }

    if (!appData.settings) appData.settings = {};
    if (!appData.settings.activeYear) { appData.settings.activeYear = realCurrentYear; appData.settings.activeMonth = realCurrentMonth; }
    let isClosed = (displayYear * 12 + currentMonth) < (appData.settings.activeYear * 12 + appData.settings.activeMonth);

    const remEl = document.getElementById('remainingValue'), dashRow = document.querySelector('.dash-row-mini');
    if (remEl && dashRow) {
        let ovBtn = `<button class="emoji-btn" style="font-size:14px; padding:0; margin-left:8px;" onclick="openTransferOverview()">🏦</button>`;
        dashRow.innerHTML = `<div style="display:flex; align-items:center; gap:6px;">${remaining < 0 ? '🔴 扣身家' : '🟢 預算仲剩'} <button class="emoji-btn" style="font-size:14px; padding:0;" onclick="openProgressSettings()">⚙️</button>${ovBtn}</div>`;
        remEl.innerHTML = remaining < 0 ? `-$${formatNumberWithComma(Math.abs(remaining))}` : `$${formatNumberWithComma(remaining)}`;
        remEl.style.color = remaining < 0 ? '#c94a4a' : '#6B8E75';
    }

    let qt = document.querySelector('.quota-text');
    if (qt) {
        let ext = totalIncome - totalFixed - totalSpend;
        let savTxt = ext >= 0 ? `🎯 極限可草: <span class="tabular" style="color:#6B8E75; font-weight:900; font-size:12px;">$${formatNumberWithComma(ext)}</span>` : `🎯 極限可草: <span class="tabular" style="color:#8a7c72; font-weight:900; font-size:12px;">$0</span> | 🚨 扣身家: <span class="tabular" style="color:#c94a4a; font-weight:900; font-size:12px;">-$${formatNumberWithComma(Math.abs(ext))}</span>`;
        let tickHtml = isClosed
            ? `<div style="position:absolute; bottom:12px; right:12px; display:flex; align-items:center; gap:4px; font-size:12px; font-weight:800; color:#527a5d; cursor:pointer;" onclick="promptUndoMasterMonthTick(${displayYear},${currentMonth})">✅ Settled</div>`
            : `<label style="position:absolute; bottom:12px; right:12px; display:flex; align-items:center; gap:4px; font-size:11px; font-weight:800; color:#a3968e; cursor:pointer;">Settle <input type="checkbox" style="width:14px; height:14px; margin:0; accent-color:#8a7c72;" onclick="event.preventDefault(); handleMasterMonthTick()"></label>`;
        let banner = isClosed ? `<div style="position:absolute; top:-12px; left:50%; transform:translateX(-50%); background:#f4eee3; color:#8a7c72; padding:2px 10px; border-radius:10px; font-size:10px; font-weight:900; border:1px solid #ebdccb; z-index:10;">🔒 歷史帳目</div>` : '';
        qt.innerHTML = `${banner}🟧 Variable exp.: ${formatNumberWithComma(manualVar)} | 🟨 卡數: ${formatNumberWithComma(cardTotal)}<br><div style="margin-top:4px;">${savTxt}</div>${tickHtml}`;
    }

    let bubble = document.getElementById('mainSavingsBubble');
    if (bubble) {
        let hasT = md.lockedSavingsTarget !== undefined, diff = hasT ? actualSavings - md.lockedSavingsTarget : 0, isNeg = hasT && diff < 0;
        let tTxt = hasT ? `🎯 目標: $${formatNumberWithComma(md.lockedSavingsTarget)}` : `🔓 未有目標`;
        let dHtml = hasT ? (diff < 0 ? `<div style="font-size:11px; font-weight:900; color:#c94a4a;">🔻-$${formatNumberWithComma(Math.abs(diff))}</div>` : (diff > 0 ? `<div style="font-size:11px; font-weight:900; color:#6B8E75;">🔥+$${formatNumberWithComma(diff)}</div>` : `<div style="font-size:11px; font-weight:900; color:#8a7c72;">${actualSavings===0?'⚖️零草錢':'✨達標'}</div>`)) : `<div style="font-size:11px; font-weight:900; color:#8a7c72;">隨心草 🍃</div>`;
        bubble.innerHTML = `<div style="display:flex; width:100%; margin-bottom:2px;"><span class="savings-bubble-title" style="margin:0; font-size:10px;">${tTxt}</span></div><div style="display:flex; justify-content:space-between; width:100%; align-items:flex-end; gap:10px;"><span style="font-size:15px; font-weight:900; color:${isNeg?'#c94a4a':'#6B8E75'}; white-space:nowrap;">🐷 $${formatNumberWithComma(actualSavings)}</span>${dHtml}</div>`;
        bubble.classList.toggle('negative', isNeg);
    }

    document.getElementById('totalIncome').innerText = formatMoney(totalIncome);
    document.getElementById('totalVariable').innerText = formatMoney(totalVariable);
    document.getElementById('totalFixed').innerText = formatMoney(totalFixed);
    let card = document.getElementById('mainDashboardCard');
    card.classList.remove('deficit', 'warning-state');
    if (bgState === 'warning') card.classList.add('warning-state');
    else if (bgState === 'deficit') card.classList.add('deficit');
}

window.lockSavingsTarget = function(itemId) {
    takeSnapshot(); let md = curData(), item = md.variable.find(i => i.id === itemId);
    if (item) {
        if (md.lockedSavingsTarget !== undefined) { delete md.lockedSavingsTarget; showToast('🔓 已解除鎖定，跟隨實際入錢'); }
        else { md.lockedSavingsTarget = parseCalculatedValue(item.amount); showToast('🎯 草錢目標已鎖定！'); }
        saveToStorage(); renderLists();
    }
};

function renderCategoryList(type, list, elementId) {
    const container = document.getElementById(elementId); container.innerHTML = '';
    let mWData = wealthData.years[displayYear] && wealthData.years[displayYear].months[currentMonth];
    let pendingWishes = type === 'variable' ? appData.wishlist.filter(w => (w.startYear || realCurrentYear) === displayYear && w.startMonth === currentMonth) : [];
    let isEmpty = list.length === 0 || (type === 'variable' && list.length === 1 && list[0].name === "💳 卡數");
    if (isEmpty && !pendingWishes.length) {
        container.innerHTML = `<div class="empty-state">📝 仲未有紀錄...<br><button onclick="addNewItem('${type}')" style="margin-top:8px; background:#ebdccb; border:none; padding:6px 12px; border-radius:8px; color:#5a4b41; font-weight:800; cursor:pointer; font-size:12px;">➕ 即刻新增</button></div>`;
    }

    list.forEach((item, index) => {
        const div = document.createElement('div'); div.className = 'budget-item'; div.setAttribute('data-id', item.id);
        let dispAmt = item.amount, comp = parseCalculatedValue(item.amount);
        if (comp !== 0 && !item.amount.toString().includes('+') && !item.amount.toString().includes('-')) dispAmt = formatNumberWithComma(comp);
        let faded = item.isPaid ? 'opacity:0.4; filter:grayscale(1); text-decoration:line-through;' : '';

        if (type === 'variable' && item.name === "💳 卡數") {
            div.classList.add('locked');
            div.innerHTML = `<div class="item-scroll-wrapper" style="${faded}"><div class="item-row-top" onclick="openLedgerStatement()" style="cursor:pointer;"><span style="width:16px; margin-right:4px;"></span><div class="item-name-input-container"><span style="font-size:13px; font-weight:700; color:#3d3332;">${item.isPaid?'✅':'💳'} 卡數</span></div><button class="emoji-btn" style="color:#a3968e; width:24px;">⋯</button><input type="text" class="item-val-input locked-val tabular" value="${dispAmt||'0'}" readonly disabled></div></div>`;
            return container.appendChild(div);
        }

        let lockInd = "", tagInd = "";
        if (type === 'variable') {
            if (item.name === "🐷 草錢") lockInd = `<button class="emoji-btn" style="font-size:11px; margin-left:6px; padding:2px 6px; color:#5a4b41; font-weight:800;" onclick="event.stopPropagation(); lockSavingsTarget('${item.id}')">${curData().lockedSavingsTarget!==undefined?'🎯':'🔒'}${(mWData&&mWData.isNormalCopied)?'🌱':''}</button>`;
            else tagInd = `<button class="emoji-btn" style="font-size:14px; margin-left:6px; color:#a3968e;" onclick="event.stopPropagation(); openCategoryPicker('input','name_${item.id}')">🏷️</button>`;
        } else if (type === 'fixed' && item.name === "🐷 LD 草錢" && mWData && mWData.isLdCopied) lockInd = `<span style="font-size:14px; margin-left:4px;">🌱</span>`;

        let cn = item.name.replace(/\s*\(\d+\/\d+\)$/, '').trim();
        let bv = (appData.vaults || []).find(v => v.status !== 'closed' && v.linkedItemName && cn === v.linkedItemName);
        if (bv) tagInd += `<span class="card-tag" style="background:#e8f0ea; color:#527a5d; margin-left:4px;">🔗 ${escapeHTML(bv.name)}</span>`;
        else if (item.vaultId) {
            let v = (appData.vaults || []).find(x => x.id === item.vaultId);
            if (v) tagInd += `<span class="card-tag" style="background:#fffaf4; color:#d07746; border:1px solid #ebdccb; margin-left:4px; cursor:pointer;" onclick="event.stopPropagation(); openVaultPicker('${type}',${index})">🏦 ${escapeHTML(v.name)} ${item.vaultAction==='deduct'?'💸代付':'📥存入'}</span>`;
        }

        let vaultBtn = !bv ? `<button class="btn-icon" style="color:#527a5d;" onclick="openVaultPicker('${type}',${index})">🏦 金庫</button>` : '';
        let transBtn = item.name !== '🐷 草錢' ? (item.isTransferred ? `<button class="btn-icon" style="color:#d07746;" onclick="revertTransferFromCard('${type}',${index})">↩️ 撤銷</button>` : `<button class="btn-icon" style="color:#527a5d;" onclick="openTransferToCardModal('${type}',${index})">💳 轉卡數</button>`) : '';
        let opStyle = item.isTransferred ? "opacity:0.5; filter:grayscale(0.5); transform:scale(0.98);" : faded;

        div.innerHTML = `<div class="item-scroll-wrapper" style="${opStyle} transition:all 0.2s;">
            <div class="item-row-top" onclick="toggleItemActions('${item.id}')">
                <span class="drag-handle" onclick="event.stopPropagation()">≡</span>
                <input type="checkbox" style="width:18px; height:18px; margin-right:6px; accent-color:#8a7c72;" ${item.isPaid?'checked':''} onclick="event.stopPropagation()" onchange="toggleItemPaid('${type}','${item.id}')">
                <div class="item-name-input-container">
                    <input type="text" id="name_${item.id}" enterkeyhint="next" class="item-name-input" value="${escapeHTML(item.name)}" style="${item.isTransferred?'text-decoration:line-through; color:#a3968e; font-size:11px;':''}" onchange="updateItemName('${type}',${index},this.value)" onfocus="this.select()" onclick="event.stopPropagation()" onkeydown="if(event.key==='Enter'||event.keyCode===13){event.preventDefault(); this.blur(); let nx=document.getElementById('amt_${item.id}'); if(nx){nx.focus(); nx.select();}}" ${item.isTransferred?'readonly disabled':''}>${lockInd}${tagInd}
                </div>
                <button class="emoji-btn" style="color:#a3968e; width:24px;" onclick="event.stopPropagation(); toggleItemActions('${item.id}')">⋯</button>
                <input type="text" inputmode="decimal" id="amt_${item.id}" class="item-val-input tabular ${item.isTransferred?'locked-val':''}" placeholder="0" value="${item.isTransferred?'0':dispAmt}" onchange="updateItemAmount('${type}',${index},this.value)" onfocus="this.select()" onclick="event.stopPropagation()" oninput="getValidNumber(this.value,'err_${item.id}')" onblur="evalMathInput(this); updateItemAmount('${type}',${index},this.value)" ${item.isTransferred?'readonly disabled':''}>
            </div>
            <div id="err_${item.id}" class="error-msg-inline" style="margin:4px 12px 0;"></div>
            <div class="item-actions-grid" id="actions_${item.id}" style="display:none;" onclick="event.stopPropagation()">
                <button class="btn-icon" onclick="copySingleItemFromLastMonth('${type}',${index})">📋 Copy</button>
                <button class="btn-icon" onclick="duplicateItem('${type}',${index})">👥 複製</button>
                <button class="btn-icon" style="color:#3b6fae;" onclick="openItemSyncModal('${type}',${index})">🌐 同步</button>
                ${vaultBtn}${transBtn}
                <button class="btn-icon" style="color:#c94a4a;" onclick="openNormalDeleteModal('${type}',${index})">🗑️ 刪除</button>
            </div>
        </div>`;
        container.appendChild(div);
    });

    if (type === 'variable' && pendingWishes.length > 0) {
        pendingWishes.forEach(w => {
            const wDiv = document.createElement('div'); wDiv.className = 'budget-item'; wDiv.style.cssText = 'border:1px dashed #ebdccb; background:#fff; margin-top:4px; cursor:pointer;';
            let pmt = calcWlPerMonthAmt(w.amountInput, w.mode, w.installments);
            wDiv.innerHTML = `<div class="item-row-top" onclick="openWishlistManageModal('${w.id}','details')"><span class="drag-handle" style="opacity:0.3;">≡</span><div class="item-name-input-container"><span style="font-size:13px; font-weight:700; color:#3d3332;">${escapeHTML(w.name)} 💭</span>${w.installments>1?`<span style="font-size:12px; color:#a3968e; margin-left:4px;">(1/${w.installments})</span>`:''}<button class="emoji-btn" style="font-size:14px; margin-left:auto; color:#a3968e;" onclick="event.stopPropagation(); handleBuyWishlist('${w.id}')">🔨</button></div><button class="emoji-btn" style="color:#a3968e; width:24px;">⋯</button><input type="text" class="item-val-input tabular" value="${formatNumberWithComma(pmt)}" style="background:transparent;" readonly disabled></div>`;
            container.appendChild(wDiv);
        });
    }
}

window.updateItemName = function(type, idx, val) {
    takeSnapshot(); let it = curData()[type][idx], p = parseSmartInput(val.trim());
    if (p.amt !== null) { it.name = applyAutoEmoji(p.name) + (p.instTag ? ` ${p.instTag}` : ""); it.amount = formatNumberWithComma(p.amt); saveToStorage(); renderLists(); return; }
    it.name = applyAutoEmoji(val.trim()); saveToStorage(); refreshData();
};
window.updateItemAmount = function(type, idx, val) {
    let n = getValidNumber(val, 'err_' + curData()[type][idx].id); if (n === null) return;
    takeSnapshot(); curData()[type][idx].amount = val.toString().trim() === "" ? "" : formatNumberWithComma(n); saveToStorage(); renderLists();
};
window.addNewItem = function(type) {
    takeSnapshot(); curData()[type].push({ id: generateId(), name: "", amount: "" }); saveToStorage(); renderLists();
    let inps = document.querySelectorAll(`#${type}List .item-name-input`); if (inps.length) inps[inps.length - 1].focus();
};
window.duplicateItem = function(type, idx) { takeSnapshot(); let it = curData()[type][idx]; curData()[type].push({ ...it, id: generateId(), name: it.name + " (複製)" }); saveToStorage(); renderLists(); showToast('👥 已複製'); };
window.copySingleItemFromLastMonth = function(type, idx) {
    let ly = currentMonth === 1 ? displayYear - 1 : displayYear, lm = currentMonth === 1 ? 12 : currentMonth - 1;
    if (!appData.years[ly] || !appData.years[ly][lm]) return customAlert('上個月無紀錄！');
    let cur = curData()[type][idx], m = appData.years[ly][lm][type].find(i => i.name === cur.name && !installmentRegex.test(i.name));
    if (!m || !m.amount) return customAlert(`上個月搵唔到「${escapeHTML(cur.name)}」金額！`);
    takeSnapshot(); cur.amount = m.amount; saveToStorage(); renderLists(); showToast('📋 已 Copy');
};
window.copyCustomItemsFromLastMonth = function(type) {
    let ly = currentMonth === 1 ? displayYear - 1 : displayYear, lm = currentMonth === 1 ? 12 : currentMonth - 1;
    if (!appData.years[ly] || !appData.years[ly][lm]) return customAlert('上個月無紀錄！');
    let bl = type === 'income' ? defaultIncome.length : (type === 'variable' ? defaultVariableExpenses.length : defaultFixedExpenses.length);
    let items = appData.years[ly][lm][type].slice(bl).filter(i => !installmentRegex.test(i.name) && !i.name.startsWith("草錢project:"));
    if (!items.length) return customAlert('上個月冇加過普通新嘢喎！');
    takeSnapshot(); items.forEach(i => curData()[type].push({ ...JSON.parse(JSON.stringify(i)), id: generateId() })); saveToStorage(); renderLists(); showToast('📋 成功複製項目');
};

// ================= 💳 轉落卡數 (單一 Dropdown + ◀ ▶) =================
window.transMonthLocked = false;
window.setTransferYM = function(y, m) { let s = document.getElementById('transYM'); if (!s) return; let v = `${y}_${m}`; if (!Array.from(s.options).some(o => o.value === v)) s.add(new Option(`${monthNames[m-1]} ${y}`, v)); s.value = v; };
window.shiftTransferYM = function(d) { let s = document.getElementById('transYM'); if (!s || !s.value) return; let [y, m] = s.value.split('_').map(Number), abs = y * 12 + m + d; if (window.transMinAbs && abs < window.transMinAbs) return; window.transMonthLocked = true; setTransferYM(Math.floor((abs - 1) / 12), (abs - 1) % 12 + 1); };
window.openTransferToCardModal = function(type, index) {
    syncTempData = { type, index }; window.transMonthLocked = false;
    let item = curData()[type][index], today = new Date(), iso = `${today.getFullYear()}-${String(today.getMonth()+1).padStart(2,'0')}-${String(today.getDate()).padStart(2,'0')}`;
    let entries = appData.ledger.filter(l => l.month === currentMonth && l.year === displayYear), cg = {}; entries.forEach(l => cg[l.card] = (cg[l.card] || 0) + l.amount);
    let defCard = appData.defaultCard || (appData.cards && appData.cards[0]) || '';
    let pills = (appData.cards || []).map(c => {
        let al = appData.cardAliases[c] ? appData.cardAliases[c].toUpperCase() : c.substring(0, 4), bal = appData.cardBalances[`${displayYear}_${currentMonth}_${c}`], tot = bal !== undefined ? bal : (cg[c] || 0), act = c === defCard;
        return `<div class="trans-card-pill" id="trans-pill-${escapeHTML(c.replace(/\s+/g,''))}" style="padding:8px 6px; background:${act?'#fffaf4':'#f4eee3'}; color:${act?'#d07746':'#8a7c72'}; border:1px solid ${act?'#d07746':'transparent'}; border-radius:12px; cursor:pointer; display:flex; flex-direction:column; align-items:center; flex:1 1 28%; min-width:80px;" onclick="selectTransferCard('${escapeHTML(c)}')"><span style="font-size:12px; font-weight:900;">${escapeHTML(al)}</span><span class="tabular" style="font-size:11px; opacity:0.8;">$${formatNumberWithComma(tot)}</span></div>`;
    }).join('');
    let actY = appData.settings.activeYear || realCurrentYear, actM = appData.settings.activeMonth || realCurrentMonth;
    let minAbs = actY * 12 + actM, maxAbs = Math.max(realCurrentYear + 1, actY + 1) * 12 + 12; window.transMinAbs = minAbs;
    let ymOpts = ''; for (let abs = minAbs; abs <= maxAbs; abs++) { let y = Math.floor((abs-1)/12), m = (abs-1)%12+1; ymOpts += `<option value="${y}_${m}">${monthNames[m-1]} ${y}</option>`; }
    showModal(`<div class="modal-title">💳 轉落卡數</div><p style="text-align:center; font-size:13px; color:#8a7c72; margin-bottom:16px;">將「<b>${escapeHTML(item.name)}</b>」($${formatNumberWithComma(parseCalculatedValue(item.amount))}) 轉入信用卡。</p><input type="hidden" id="transCard" value="${escapeHTML(defCard)}"><div style="display:flex; flex-wrap:wrap; gap:8px; margin-bottom:20px;">${pills}</div><input type="date" id="transDate" class="modal-input" value="${iso}" style="margin-bottom:8px;" onchange="recalcTransferCycle()"><div style="display:flex; align-items:center; gap:6px; margin-bottom:20px;"><button type="button" class="modal-btn" style="margin:0; width:40px; height:36px; padding:0; background:#f4eee3; border:1px solid #ebdccb;" onclick="shiftTransferYM(-1)">◀</button><select id="transYM" style="flex:1; text-align:center;" onchange="window.transMonthLocked=true;">${ymOpts}</select><button type="button" class="modal-btn" style="margin:0; width:40px; height:36px; padding:0; background:#f4eee3; border:1px solid #ebdccb;" onclick="shiftTransferYM(1)">▶</button></div><div class="modal-2x2-grid"><button class="modal-2x2-btn btn-earth-close" onclick="closeModal()">取消</button><button class="modal-2x2-btn btn-earth-primary" style="background:#527a5d; color:#fff;" onclick="execTransferToCard()">✅ 確定轉移</button></div>`);
    setTimeout(recalcTransferCycle, 80);
};
window.selectTransferCard = function(c) {
    document.getElementById('transCard').value = c;
    document.querySelectorAll('.trans-card-pill').forEach(el => { el.style.borderColor = 'transparent'; el.style.background = '#f4eee3'; el.style.color = '#8a7c72'; });
    let act = document.getElementById('trans-pill-' + c.replace(/\s+/g, ''));
    if (act) { act.style.borderColor = '#d07746'; act.style.background = '#fffaf4'; act.style.color = '#d07746'; }
    recalcTransferCycle();
};
window.recalcTransferCycle = function() {
    if (window.transMonthLocked) return;
    let rd = document.getElementById('transDate').value, card = document.getElementById('transCard').value; if (!rd || !card) return;
    let d = new Date(rd); if (isNaN(d)) return;
    let m = d.getMonth() + 2, y = d.getFullYear(); if (m > 12) { m -= 12; y++; }
    if (appData.cardSettings && appData.cardSettings[card] && appData.cardSettings[card].cutoff && d.getDate() > parseInt(appData.cardSettings[card].cutoff)) { m++; if (m > 12) { m -= 12; y++; } }
    if (appData.settings && appData.settings.activeYear && (y * 12 + m) < (appData.settings.activeYear * 12 + appData.settings.activeMonth)) { y = appData.settings.activeYear; m = appData.settings.activeMonth; }
    setTransferYM(y, m);
};
window.execTransferToCard = function() {
    let { type, index } = syncTempData, item = curData()[type][index], card = document.getElementById('transCard').value, rd = document.getElementById('transDate').value, [y, m] = document.getElementById('transYM').value.split('_').map(Number);
    let amt = parseCalculatedValue(item.amount); if (amt <= 0) return customAlert("呢個項目冇金額！");
    takeSnapshot(); initYear(y); let lid = generateId();
    appData.ledger.push({ id: lid, isoDate: rd, date: formatDateStr(rd), month: m, year: y, name: item.name, card, amount: amt, remark: "" });
    item.originalName = item.name; item.originalAmount = amt; item.linkedLedgerId = lid; item.name += " (已轉卡數)"; item.amount = ""; item.isTransferred = true;
    saveToStorage(); updateAutoCardSum(); renderLists(); closeModal(); showToast('💳 成功轉做卡數！');
};
window.revertTransferFromCard = function(type, index) {
    takeSnapshot(); let item = curData()[type][index];
    if (item.linkedLedgerId) appData.ledger = appData.ledger.filter(l => l.id !== item.linkedLedgerId);
    item.name = item.originalName || item.name.replace(" (已轉卡數)", ""); item.amount = formatNumberWithComma(item.originalAmount || 0); item.isTransferred = false;
    delete item.originalName; delete item.originalAmount; delete item.linkedLedgerId;
    saveToStorage(); updateAutoCardSum(); renderLists(); showToast('↩️ 成功撤銷');
};

// ================= 🗑️ 刪除、同步與分期 =================
window.openNormalDeleteModal = function(type, index) {
    syncTempData = { type, index }; let item = curData()[type][index]; if (!item) return;
    let baseName = item.name.match(installmentRegex) ? item.name.match(installmentRegex)[1].trim() : item.name;
    let found = [];
    for (let y = displayYear; y <= displayYear + 1; y++) {
        if (!appData.years[y]) continue;
        for (let m = (y === displayYear ? currentMonth : 1); m <= 12; m++) {
            if (appData.years[y][m] && appData.years[y][m][type].some(i => (i.name.match(installmentRegex) ? i.name.match(installmentRegex)[1].trim() : i.name) === baseName)) found.push({ y, m });
        }
    }
    if (found.length <= 1) { customConfirm(`確定要刪除「<b>${escapeHTML(item.name)}</b>」？`, () => { takeSnapshot(); curData()[type].splice(index, 1); saveToStorage(); renderLists(); showToast('🗑️ 已刪除'); }); return; }
    let cbHtml = found.map(f => `<label style="display:flex; align-items:center; gap:8px; font-size:13px; font-weight:700; padding:4px 0;"><input type="checkbox" class="del-month-cb" value="${f.y}_${f.m}" checked> ${monthNames[f.m-1]} ${f.y}</label>`).join('');
    showModal(`<div class="modal-title">🗑️ 刪除「${escapeHTML(baseName)}」</div><button class="modal-btn" style="background:#f4eee3; margin-bottom:12px;" onclick="takeSnapshot(); curData()['${type}'].splice(${index},1); saveToStorage(); renderLists(); closeModal(); showToast('🗑️ 已刪除');">🗑️ 淨係刪除今個月</button><div style="flex:1; overflow-y:auto; border:1px solid #ebdccb; border-radius:10px; padding:12px; background:#fffdf9; margin-bottom:12px;">${cbHtml}</div><div class="modal-2x2-grid"><button class="modal-2x2-btn btn-earth-close" onclick="closeModal()">取消</button><button class="modal-2x2-btn" style="background:#c94a4a; color:#fff;" onclick="execBatchDeleteCustom('${escapeHTML(baseName)}')">🗑️ 刪除已勾選</button></div>`);
};
window.execBatchDeleteCustom = function(baseName) {
    let cbs = Array.from(document.querySelectorAll('.del-month-cb:checked')); if (!cbs.length) return;
    takeSnapshot(); let { type } = syncTempData;
    cbs.forEach(cb => { let [y, m] = cb.value.split('_').map(Number); if (appData.years[y] && appData.years[y][m]) appData.years[y][m][type] = appData.years[y][m][type].filter(i => (i.name.match(installmentRegex) ? i.name.match(installmentRegex)[1].trim() : i.name) !== baseName); });
    saveToStorage(); renderLists(); closeModal(); showToast(`🗑️ 已刪除 ${cbs.length} 個月份`);
};

function syncItemToYearMonth(y, m, type, src, mode) {
    initYear(y); let list = appData.years[y][m][type], t = list.find(i => i.id === src.id) || list.find(i => i.name === src.name);
    if (t) { if (mode !== 'amount_only') t.name = src.name; if (mode !== 'name_only') t.amount = src.amount; }
    else { let ni = JSON.parse(JSON.stringify(src)); if (mode === 'name_only') ni.amount = ""; list.push(ni); }
}
window.openItemSyncModal = function(type, index) {
    syncTempData = { type, index }; let item = curData()[type][index], curAmt = item.amount ? parseCalculatedValue(item.amount) : "";
    showModal(`<div class="modal-title">🌐 同步 / 建立分期</div><div style="background:#fffdf9; border:1px solid #ebdccb; border-radius:12px; padding:14px; margin-bottom:14px;"><div class="tab-container" style="margin-bottom:12px;"><button class="tab-btn active" id="sync-mode-full" onclick="setSyncModeUI('full')">名+銀碼</button><button class="tab-btn" id="sync-mode-name_only" onclick="setSyncModeUI('name_only')">項目名</button><button class="tab-btn" id="sync-mode-amount_only" onclick="setSyncModeUI('amount_only')">銀碼</button></div><input type="hidden" id="single_sync_mode" value="full"><div style="display:flex; gap:8px;"><button class="modal-2x2-btn btn-earth-close" onclick="execSyncFutureAll()">➡️ 同步至下年底</button><button class="modal-2x2-btn btn-earth-primary" onclick="openSpecificMonthsSyncModal()">☑️ 特定月份</button></div></div><div style="background:#fffdf9; border:1px solid #ebdccb; border-radius:12px; padding:14px;"><div style="font-size:13px; font-weight:800; color:#8a7c72; margin-bottom:10px;">💳 建立分期</div><div style="display:flex; gap:8px; margin-bottom:8px;"><select id="instSyncMode" style="flex:1;"><option value="per_month">每期</option><option value="total">總額</option></select><input type="text" id="instSyncAmt" inputmode="decimal" class="modal-input tabular" value="${curAmt}" style="flex:1;"></div><input type="number" id="installmentCount" class="modal-input tabular" value="12" placeholder="期數 (2-24)" style="margin-bottom:10px;"><button class="modal-btn btn-earth-primary" style="margin:0;" onclick="execInstallmentSync()">➡️ 執行建立</button></div><button class="modal-btn btn-earth-close" onclick="closeModal()">返回</button>`);
};
window.setSyncModeUI = function(mode) { ['full', 'name_only', 'amount_only'].forEach(m => document.getElementById('sync-mode-' + m).classList.toggle('active', m === mode)); document.getElementById('single_sync_mode').value = mode; };
window.execSyncFutureAll = function() {
    let mode = document.getElementById('single_sync_mode').value, { type, index } = syncTempData, item = curData()[type][index];
    takeSnapshot(); for (let y = displayYear; y <= realCurrentYear + 1; y++) for (let m = (y === displayYear ? currentMonth + 1 : 1); m <= 12; m++) syncItemToYearMonth(y, m, type, item, mode);
    saveToStorage(); renderLists(); closeModal(); showToast('🌐 已同步至下年底');
};
window.openSpecificMonthsSyncModal = function() {
    syncTempData.mode = document.getElementById('single_sync_mode').value;
    let startAbs = displayYear * 12 + currentMonth + 1, maxAbs = (displayYear + 1) * 12 + 12, cbHtml = '';
    for (let abs = startAbs; abs <= maxAbs; abs++) { let y = Math.floor((abs-1)/12), m = (abs-1)%12+1; cbHtml += `<label style="display:flex; align-items:center; gap:6px; font-size:13px; font-weight:700;"><input type="checkbox" class="sync-month-cb" value="${y}_${m}" checked> ${monthNames[m-1]} ${y}</label>`; }
    showModal(`<div class="modal-title">🎯 選擇特定同步月份</div><div style="flex:1; overflow-y:auto; display:grid; grid-template-columns:1fr 1fr; gap:8px; border:1px solid #ebdccb; border-radius:10px; padding:12px; margin-bottom:14px; background:#fffdf9;">${cbHtml}</div><div class="modal-2x2-grid"><button class="modal-2x2-btn btn-earth-close" onclick="closeModal()">取消</button><button class="modal-2x2-btn btn-earth-primary" onclick="execSpecificMonthsSync()">✅ 確認同步</button></div>`);
};
window.execSpecificMonthsSync = function() {
    let cbs = document.querySelectorAll('.sync-month-cb:checked'); if (!cbs.length) return;
    takeSnapshot(); let { type, index, mode } = syncTempData, item = curData()[type][index];
    cbs.forEach(cb => { let [y, m] = cb.value.split('_').map(Number); syncItemToYearMonth(y, m, type, item, mode); });
    saveToStorage(); renderLists(); closeModal(); showToast(`🌐 已同步至 ${cbs.length} 個月份`);
};
window.execInstallmentSync = function() {
    let count = parseInt(document.getElementById('installmentCount').value), amt = getValidNumber(document.getElementById('instSyncAmt').value);
    if (isNaN(count) || count < 2 || count > 24 || !amt || amt <= 0) return customAlert('請輸入有效金額同期數 (2-24)');
    let pAmtStr = formatNumberWithComma(calcWlPerMonthAmt(amt, document.getElementById('instSyncMode').value, count)), { type, index } = syncTempData, base = curData()[type][index].name.replace(/\s*\(\d+\/\d+\)$/, '');
    takeSnapshot(); curData()[type][index].name = `${base} (1/${count})`; curData()[type][index].amount = pAmtStr;
    for (let i = 1; i < count; i++) { let abs = displayYear * 12 + currentMonth + i, ty = Math.floor((abs-1)/12), tm = (abs-1)%12+1; initYear(ty); appData.years[ty][tm][type].push({ id: generateId(), name: `${base} (${i+1}/${count})`, amount: pAmtStr }); }
    saveToStorage(); renderLists(); closeModal(); showToast('💳 成功建立分期');
};

// ================= 👑 對數及月結 (Month Close) =================
window.toggleItemPaid = function(type, id) { takeSnapshot(); let it = curData()[type].find(i => i.id === id); if (it) it.isPaid = !it.isPaid; saveToStorage(); renderLists(); };
window.toggleSingleCardPaid = function(cName) {
    takeSnapshot(); if (!appData.cardPaid) appData.cardPaid = {};
    let k = `${displayYear}_${currentMonth}_${cName}`; appData.cardPaid[k] = !appData.cardPaid[k];
    let entries = appData.ledger.filter(l => l.month === currentMonth && l.year === displayYear), active = new Set(entries.map(l => l.card));
    Object.keys(appData.cardBalances || {}).forEach(bk => { let p = bk.split('_'); if (p.length === 3 && parseInt(p[0]) === displayYear && parseInt(p[1]) === currentMonth) active.add(p[2]); });
    let allPaid = active.size > 0 && Array.from(active).every(c => appData.cardPaid[`${displayYear}_${currentMonth}_${c}`]);
    let ci = curData().variable.find(i => i.name === '💳 卡數'); if (ci) ci.isPaid = allPaid;
    saveToStorage(); openLedgerStatement(); renderLists();
    if (allPaid && appData.cardPaid[k]) setTimeout(() => showToast('✅ 恭喜！本月所有卡數已找清！'), 300);
};
window.handleMasterMonthTick = function() { customConfirm(`確定要結算 <b>${monthNames[currentMonth-1]} ${displayYear}</b> 嗎？<br>結算後，系統將自動進入下個月！`, execMasterMonthTick); };
window.execMasterMonthTick = function() {
    takeSnapshot(); let nm = currentMonth === 12 ? 1 : currentMonth + 1, ny = currentMonth === 12 ? displayYear + 1 : displayYear;
    appData.settings.activeMonth = nm; appData.settings.activeYear = ny; defaultYear = ny; defaultMonth = nm; displayYear = ny; currentMonth = nm; wlAsAtYear = ny; wlAsAtMonth = nm; wealthData.asAtYear = ny; wealthData.asAtMonth = nm;
    pruneOldMonths(true); saveToStorage(); initYear(ny); switchView('budget'); showToast(`🚀 結算成功！已進入 ${monthNames[nm-1]} ${ny}`);
};
window.promptUndoMasterMonthTick = function(y, m) {
    customConfirm(`確定要將 <b>${monthNames[m-1]} ${y}</b> 重新設為「本期月份」嗎？`, () => {
        takeSnapshot(); appData.settings.activeMonth = m; appData.settings.activeYear = y; defaultYear = y; defaultMonth = m; displayYear = y; currentMonth = m; wlAsAtYear = y; wlAsAtMonth = m; wealthData.asAtYear = y; wealthData.asAtMonth = m;
        saveToStorage(); initYear(y); switchView('budget'); showToast(`🔓 已解鎖！重新回到 ${monthNames[m-1]} ${y}`);
    });
};

// ================= 🌱 草錢、專項金庫、儲蓄目標 & 願望 =================
function getRealMonthFinancials(y, m) {
    if (!appData.years[y] || !appData.years[y][m]) return { remaining: 0, targetSaving: 0 };
    let d = appData.years[y][m], inc = d.income.reduce((s, i) => s + parseCalculatedValue(i.amount), 0), fix = d.fixed.reduce((s, i) => s + parseCalculatedValue(i.amount), 0), va = d.variable.reduce((s, i) => s + parseCalculatedValue(i.amount), 0), ts = d.variable.find(i => i.name === "🐷 草錢");
    return { remaining: inc - fix - va, targetSaving: ts ? parseCalculatedValue(ts.amount) : 0 };
}
function calculateRealTotalSaved(endY, endM, filter) {
    let total = 0;
    for (let y = realCurrentYear; y <= endY; y++) for (let m = (y === realCurrentYear ? realCurrentMonth : 1); m <= (y === endY ? endM : 12); m++) {
        let mw = wealthData.years[y] && wealthData.years[y].months[m]; if (!mw || !appData.years[y] || !appData.years[y][m]) continue;
        if (mw.isNormalCounted === undefined) mw.isNormalCounted = mw.isCounted; if (mw.isLdCounted === undefined) mw.isLdCounted = mw.isCounted;
        let bn = appData.years[y][m].variable.find(i => i.name === "🐷 草錢"), bl = appData.years[y][m].fixed.find(i => i.name === "🐷 LD 草錢");
        let n = mw.normalSaving !== "" ? parseCalculatedValue(mw.normalSaving) : (bn ? parseCalculatedValue(bn.amount) : 0);
        let l = mw.ldSaving !== "" ? parseCalculatedValue(mw.ldSaving) : (bl ? parseCalculatedValue(bl.amount) : 0);
        if ((filter === 'all' || filter === 'normal') && mw.isNormalCounted) total += n;
        if ((filter === 'all' || filter === 'ld') && mw.isLdCounted) total += l;
        (mw.adjustments || []).forEach(a => { let t = a.type || 'normal'; if ((filter === 'all' || filter === t) && ((t === 'normal' && mw.isNormalCounted) || (t === 'ld' && mw.isLdCounted))) total += parseCalculatedValue(a.amount); });
    }
    if (filter === 'all' || filter === 'normal') {
        for (let abs = realCurrentYear * 12 + realCurrentMonth + 1; abs <= endY * 12 + endM; abs++) {
            let y = Math.floor((abs-1)/12), m = (abs-1)%12+1;
            if (appData.deficitChecked && appData.deficitChecked[`${y}_${m}`]) { let f = getRealMonthFinancials(y, m); if (f.remaining < 0) total += f.remaining; }
        }
    }
    return total;
}

window.switchSavingsTab = function(t) { savingsTabMode = t; document.getElementById('sav-tab-btn-timeline').classList.toggle('active', t === 'timeline'); document.getElementById('sav-tab-btn-projects').classList.toggle('active', t === 'projects'); document.getElementById('savingsTimelineContainer').style.display = t === 'timeline' ? 'block' : 'none'; document.getElementById('savingsProjectsContainer').style.display = t === 'projects' ? 'block' : 'none'; };
window.toggleSavingsMonthCollapse = function(k) { collapsedSavingsMonths[k] = !collapsedSavingsMonths[k]; renderSavingsView(); };
window.toggleAllSavingsMonths = function() { isAllSavingsMonthsExpanded = !isAllSavingsMonthsExpanded; Object.keys(collapsedSavingsMonths).forEach(k => collapsedSavingsMonths[k] = !isAllSavingsMonthsExpanded); renderSavingsView(); showToast(isAllSavingsMonthsExpanded ? "📂 已展開所有月份" : "📁 已摺疊所有月份"); };
window.toggleSavingCounted = function(y, m, t, st) { takeSnapshot(); initYear(y); let mw = wealthData.years[y].months[m]; if (t === 'normal') mw.isNormalCounted = st; else mw.isLdCounted = st; mw.isCounted = mw.isNormalCounted || mw.isLdCounted; saveToStorage(); renderAllViews(); };
window.toggleMonthPaid = function(y, m, e) { e.stopPropagation(); takeSnapshot(); initYear(y); wealthData.years[y].months[m].isPaid = !wealthData.years[y].months[m].isPaid; saveToStorage(); renderAllViews(); };
window.toggleMonthCounted = function(y, m, st) { takeSnapshot(); initYear(y); let mw = wealthData.years[y].months[m]; mw.isCounted = st; mw.isNormalCounted = st; mw.isLdCounted = st; saveToStorage(); renderAllViews(); };
window.updateBaseWealth = function(v) { takeSnapshot(); wealthData.baseWealth = parseCalculatedValue(v); saveToStorage(); renderAllViews(); };
window.updateLdBalance = function(v) { takeSnapshot(); let nt = parseCalculatedValue(v); wealthData.baseLdWealth = nt - calculateRealTotalSaved(wealthData.asAtYear, wealthData.asAtMonth, 'ld'); saveToStorage(); renderAllViews(); showToast("🏠 LD 結餘已更新"); };
window.setSavingsFilter = function(f) { savingsFilter = f; document.querySelectorAll('#savingsTimelineContainer .filter-btn').forEach(b => b.classList.remove('active')); document.getElementById('filter-' + f).classList.add('active'); renderAllViews(); };
window.setWishlistFilter = function(f) { wishlistFilter = f; document.querySelectorAll('#wishlistView .filter-btn').forEach(b => b.classList.remove('active')); let b = document.getElementById('wl-filter-' + f); if (b) b.classList.add('active'); renderAllViews(); };
window.addAdjustment = function(y, m, t = 'normal') { takeSnapshot(); initYear(y); if (!wealthData.years[y].months[m].adjustments) wealthData.years[y].months[m].adjustments = []; wealthData.years[y].months[m].adjustments.push({ name: t === 'ld' ? "LD 調整" : "調整", amount: "", type: t }); saveToStorage(); renderAllViews(); };
window.updateAdjustment = function(y, m, i, f, v) { takeSnapshot(); wealthData.years[y].months[m].adjustments[i][f] = v; saveToStorage(); renderAllViews(); };
window.deleteAdjustment = function(y, m, i) { takeSnapshot(); wealthData.years[y].months[m].adjustments.splice(i, 1); saveToStorage(); renderAllViews(); };
window.toggleDeficitCheck = function(y, m, c) { takeSnapshot(); if (!appData.deficitChecked) appData.deficitChecked = {}; appData.deficitChecked[`${y}_${m}`] = c; saveToStorage(); renderAllViews(); };
window.openTransferLdModal = function() {
    let maxLd = (wealthData.baseLdWealth || 0) + calculateRealTotalSaved(wealthData.asAtYear, wealthData.asAtMonth, 'ld');
    showAlertModal(`<div class="modal-title" style="color:#d07746;">🏠 提取 LD 金庫</div><div style="text-align:center; background:#f4eee3; padding:8px; border-radius:8px; margin-bottom:14px;"><div style="font-size:11px; color:#8a7c72;">🏠 LD 目前結餘</div><div class="tabular" style="font-size:18px; font-weight:900; color:#d07746;">$${formatNumberWithComma(maxLd)}</div></div><div style="display:flex; justify-content:space-between; margin-bottom:6px;"><span style="font-size:12px; font-weight:800; color:#8a7c72;">提取金額：</span><button class="btn-text" style="color:#d07746; padding:0;" onclick="document.getElementById('ldTransferAmt').value='${maxLd}'; evalMathInput(document.getElementById('ldTransferAmt'));">⚡ 全部提取</button></div><input type="text" inputmode="none" id="ldTransferAmt" class="modal-input tabular" placeholder="0.00" style="margin-bottom:16px; font-size:20px; text-align:center;"><div class="modal-2x2-grid" style="margin-top:0;"><button class="modal-2x2-btn btn-earth-close" onclick="closeAlertModal()">取消</button><button class="modal-2x2-btn" style="background:#d07746; color:#fff;" onclick="execTransferLd()">確定提取</button></div>`);
};
window.execTransferLd = function() {
    let amt = getValidNumber(document.getElementById('ldTransferAmt').value); if (!amt || amt <= 0) return customAlert("請輸入有效金額！");
    takeSnapshot(); initYear(displayYear); wealthData.years[displayYear].months[currentMonth].adjustments.push({ name: "提取至主戶口", amount: `-${amt}`, type: 'ld' });
    wealthData.baseWealth = parseCalculatedValue(wealthData.baseWealth) + amt; saveToStorage(); closeAlertModal(); renderAllViews(); showToast(`🏦 成功將 $${formatNumberWithComma(amt)} 轉入主戶口`);
};

// 專項金庫 Vaults
window.getVaultAutoData = function(v) {
    let total = 0, records = [], endAbs = displayYear * 12 + currentMonth + 1;
    for (let y in appData.years) for (let m = 1; m <= 12; m++) {
        let abs = parseInt(y) * 12 + m; if (abs > endAbs || !appData.years[y][m]) continue;
        ['income', 'variable', 'fixed'].forEach(t => (appData.years[y][m][t] || []).forEach(it => {
            let amt = parseCalculatedValue(it.amount); if (amt === 0) return;
            let byN = v.linkedItemName && it.name.replace(/\s*\(\d+\/\d+\)$/, '').includes(v.linkedItemName), byI = it.vaultId === v.id;
            if (byN || byI) {
                let fa = (byI && it.vaultAction === 'deduct') ? -Math.abs(amt) : Math.abs(amt), ig = v.ignoredMonths && v.ignoredMonths.includes(`${y}_${m}_${it.id}`);
                if (!ig) total += fa;
                records.push({ date: `${monthNames[m-1]} ${y}`, sortKey: abs, note: it.name, amt: ig ? 0 : fa, isAuto: true, ignoreKey: `${y}_${m}_${it.id}`, isIgnored: ig });
            }
        }));
    }
    return { total, records };
};
window.renderVaultsDashboard = function() {
    let c = document.getElementById('vaultsDashboardContainer'); if (!c) return;
    let active = (appData.vaults || []).filter(v => v.status !== 'closed');
    if (!active.length) { c.innerHTML = `<div style="text-align:center; padding:16px; background:#fffdf9; border:1px dashed #ebdccb; border-radius:12px; color:#a3968e; font-size:13px; cursor:pointer;" onclick="openCreateVaultModal()">+ 尚未建立任何金庫 (按此新增)</div>`; return; }
    let cards = active.map(v => {
        let man = (v.history || []).filter(h => !h.isIgnored).reduce((s, h) => s + h.amt, 0), bal = man + getVaultAutoData(v).total, pct = v.target > 0 ? Math.min(100, bal / v.target * 100) : 0;
        return `<div style="background:#fffdf9; border:1px solid #ebdccb; border-radius:10px; padding:10px; min-width:130px; flex:1; cursor:pointer;" onclick="openVaultDetails('${v.id}')"><div style="display:flex; justify-content:space-between; margin-bottom:6px;"><span style="font-size:13px; font-weight:800; color:#5a4b41;">${escapeHTML(v.name)}</span>${v.linkedItemName?`<span style="font-size:9px; background:#e8f0ea; color:#527a5d; padding:2px 4px; border-radius:4px;">🔗 ${escapeHTML(v.linkedItemName)}</span>`:''}</div><div class="tabular" style="font-size:16px; font-weight:900; color:#b84a4a;">$${formatNumberWithComma(bal)}</div>${v.target>0?`<div style="font-size:9px; color:#a3968e; display:flex; justify-content:space-between; margin-top:4px;"><span>目標: $${formatNumberWithComma(v.target)}</span><span>${Math.round(pct)}%</span></div><div style="width:100%; height:4px; background:#f4eee3; border-radius:2px; overflow:hidden; margin-top:2px;"><div style="width:${pct}%; height:100%; background:#8a7c72;"></div></div>`:''}</div>`;
    }).join('');
    c.innerHTML = `<div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:8px; padding:0 4px;"><div style="font-size:13px; font-weight:800; color:#8a7c72;">🏦 專項金庫</div><button class="btn-text" style="font-size:11px; padding:0; color:#8a7c72;" onclick="openCreateVaultModal()">+ 新增</button></div><div style="display:flex; gap:10px; overflow-x:auto; padding-bottom:8px;">${cards}</div>`;
};
window.openCreateVaultModal = function(isEdit = false, vid = null) {
    let v = isEdit ? appData.vaults.find(x => x.id === vid) : null;
    showModal(`<div class="modal-title">${isEdit?'⚙️ 金庫設定':'🏦 新增金庫'}</div><input type="text" id="vaultFormName" class="modal-input" value="${v?escapeHTML(v.name):''}" placeholder="金庫名稱..." style="margin-bottom:12px;"><input type="number" id="vaultFormTarget" class="modal-input tabular" value="${v?v.target:''}" placeholder="目標金額 (Optional)" style="margin-bottom:12px;"><input type="text" id="vaultFormLink" class="modal-input" value="${v?escapeHTML(v.linkedItemName||''):''}" placeholder="🔗 自動連動關鍵字 (如: 保險)" style="margin-bottom:16px;"><div class="modal-2x2-grid">${isEdit?`<button class="modal-2x2-btn btn-earth-danger" onclick="deleteVault('${vid}')">🗑️ 刪除</button>`:`<button class="modal-2x2-btn btn-earth-close" onclick="closeModal()">取消</button>`}<button class="modal-2x2-btn btn-earth-primary" onclick="saveVaultForm('${vid}')">💾 儲存</button></div>`);
};
window.saveVaultForm = function(vid) {
    let name = document.getElementById('vaultFormName').value.trim(); if (!name) return customAlert('請輸入金庫名稱！');
    takeSnapshot();
    if (vid && vid !== 'null') { let v = appData.vaults.find(x => x.id === vid); v.name = name; v.target = parseFloat(document.getElementById('vaultFormTarget').value) || 0; v.linkedItemName = document.getElementById('vaultFormLink').value.trim(); }
    else appData.vaults.push({ id: 'v_' + Date.now(), name, target: parseFloat(document.getElementById('vaultFormTarget').value) || 0, linkedItemName: document.getElementById('vaultFormLink').value.trim(), ignoredMonths: [], status: 'active', history: [] });
    saveToStorage(); closeModal(); renderAllViews(); showToast('🏦 儲存成功');
};
window.toggleVaultIgnore = function(vid, key) { let v = appData.vaults.find(x => x.id === vid); if (!v) return; takeSnapshot(); if (!v.ignoredMonths) v.ignoredMonths = []; v.ignoredMonths = v.ignoredMonths.includes(key) ? v.ignoredMonths.filter(m => m !== key) : [...v.ignoredMonths, key]; saveToStorage(); openVaultDetails(vid); renderAllViews(); };
window.deleteVaultHistory = function(vid, hid) { takeSnapshot(); let v = appData.vaults.find(x => x.id === vid), h = v && v.history && v.history.find(x => x.id === hid); if (h) { h.isIgnored = !h.isIgnored; saveToStorage(); openVaultDetails(vid); renderAllViews(); } };
window.openVaultDetails = function(vid) {
    let v = appData.vaults.find(x => x.id === vid); if (!v) return;
    let man = (v.history || []).filter(h => !h.isIgnored).reduce((s, h) => s + h.amt, 0), auto = getVaultAutoData(v), bal = man + auto.total;
    let merged = [...(v.history || []).map(h => ({ ...h, isAuto: false, sortKey: 99999999 })), ...auto.records].sort((a, b) => b.sortKey - a.sortKey);
    let rows = merged.map(h => `<div style="display:grid; grid-template-columns:1fr auto auto; align-items:center; gap:4px; padding:8px 0; border-bottom:1px dashed #f0ebe6; font-size:13px; ${h.isIgnored?'text-decoration:line-through; opacity:0.4;':''}"><div><div style="color:#5a4b41; font-weight:700;">${h.isAuto?'🔗':'✍️'} ${escapeHTML(h.note)}</div><div style="color:#a3968e; font-size:10px;">${h.date}</div></div><button class="emoji-btn" style="color:#c94a4a;" onclick="${h.isAuto?`toggleVaultIgnore('${v.id}','${h.ignoreKey}')`:`deleteVaultHistory('${v.id}','${h.id}')`}">${h.isIgnored?'↩️':'🗑️'}</button><div class="tabular" style="font-weight:900; color:${h.amt<0?'#b84a4a':'#6B8E75'};">${h.amt>0?'+':''}$${formatNumberWithComma(Math.abs(h.amt))}</div></div>`).join('');
    showModal(`<div class="modal-title">${escapeHTML(v.name)} <button class="emoji-btn" onclick="openCreateVaultModal(true,'${vid}')">⚙️</button></div><div style="background:#fffdf9; border:1px solid #ebdccb; border-radius:12px; padding:16px; margin-bottom:14px;"><div class="tabular" style="text-align:center; font-size:26px; font-weight:900; color:#b84a4a; margin-bottom:12px;">$${formatNumberWithComma(bal)}</div><div style="display:flex; gap:10px;"><button class="modal-2x2-btn btn-earth-primary" style="flex:1; background:#f4eee3;" onclick="openVaultTransact('${vid}','add')">📥 獨立存入</button><button class="modal-2x2-btn" style="flex:1; background:#b84a4a; color:#fff;" onclick="openVaultTransact('${vid}','deduct')">💸 獨立提款</button></div></div><div style="flex:1; background:#fffdf9; border:1px solid #ebdccb; border-radius:12px; padding:0 12px; overflow-y:auto;">${rows || '<div class="empty-state">無紀錄</div>'}</div>`);
};
window.openVaultTransact = function(vid, type) {
    let isD = type === 'deduct';
    showModal(`<div class="modal-title">${isD?'💸 獨立提款':'📥 獨立存入'}</div><input type="text" inputmode="decimal" id="vTransAmt" class="modal-input tabular" placeholder="0" style="margin-bottom:12px; font-size:24px; height:50px;"><input type="text" id="vTransNote" class="modal-input" placeholder="備註..." style="margin-bottom:16px;"><div class="modal-2x2-grid"><button class="modal-2x2-btn btn-earth-close" onclick="openVaultDetails('${vid}')">返回</button><button class="modal-2x2-btn btn-earth-primary" onclick="execVaultTransact('${vid}',${isD})">💾 確認</button></div>`);
};
window.execVaultTransact = function(vid, isD) {
    let v = appData.vaults.find(x => x.id === vid), amt = getValidNumber(document.getElementById('vTransAmt').value), note = document.getElementById('vTransNote').value.trim() || (isD ? '獨立提款' : '獨立存款');
    if (!amt || amt <= 0) return customAlert('請輸入有效金額！');
    takeSnapshot(); let t = new Date(); if (!v.history) v.history = [];
    v.history.push({ id: 'vh_' + Date.now(), date: `${t.getFullYear()}-${String(t.getMonth()+1).padStart(2,'0')}-${String(t.getDate()).padStart(2,'0')}`, amt: isD ? -amt : amt, note, isIgnored: false });
    saveToStorage(); openVaultDetails(vid); renderAllViews(); showToast(isD ? '💸 已扣數' : '📥 已存入');
};
window.deleteVault = function(vid) { customConfirm('確定刪除此金庫？', () => { takeSnapshot(); appData.vaults = appData.vaults.filter(x => x.id !== vid); saveToStorage(); closeModal(); renderAllViews(); showToast('🗑️ 金庫已刪除'); }); };
window.openVaultPicker = function(type, index) {
    let active = (appData.vaults || []).filter(v => v.status !== 'closed'); if (!active.length) return customAlert("未有任何金庫！");
    let item = curData()[type][index], opts = active.map(v => `<option value="${v.id}" ${item.vaultId===v.id?'selected':''}>🏦 ${escapeHTML(v.name)}</option>`).join('');
    showModal(`<div class="modal-title">🏦 Tag 落金庫</div><select id="pickVaultId" style="width:100%; margin-bottom:12px;">${opts}</select><select id="pickVaultAction" style="width:100%; margin-bottom:16px;"><option value="deduct" ${item.vaultAction==='deduct'?'selected':''}>💸 由金庫代付 (免扣當月 Quota)</option><option value="add" ${item.vaultAction==='add'?'selected':''}>📥 額外存入金庫</option></select><div class="modal-2x2-grid"><button class="modal-2x2-btn btn-earth-danger" onclick="takeSnapshot(); delete curData()['${type}'][${index}].vaultId; saveToStorage(); renderLists(); closeModal();">解除 Tag</button><button class="modal-2x2-btn btn-earth-primary" onclick="takeSnapshot(); let it=curData()['${type}'][${index}]; it.vaultId=document.getElementById('pickVaultId').value; it.vaultAction=document.getElementById('pickVaultAction').value; saveToStorage(); renderLists(); closeModal();">💾 確定</button></div>`);
};

function renderSavingsView() {
    renderProjects(); renderVaultsDashboard();
    let base = parseCalculatedValue(wealthData.baseWealth);
    document.getElementById('baseWealthInput').value = base ? formatNumberWithComma(base) : "";
    let norm = calculateRealTotalSaved(wealthData.asAtYear, wealthData.asAtMonth, 'normal'), ld = (wealthData.baseLdWealth || 0) + calculateRealTotalSaved(wealthData.asAtYear, wealthData.asAtMonth, 'ld');
    let finalW = base + norm, locked = (appData.vaults || []).filter(v => v.status !== 'closed').reduce((s, v) => s + Math.max(0, (v.history || []).filter(h => !h.isIgnored).reduce((a, b) => a + b.amt, 0) + getVaultAutoData(v).total), 0);
    document.getElementById('totalWealthValue').innerText = formatNumberWithComma(finalW);
    document.getElementById('freeWealthValue').innerText = formatNumberWithComma(finalW - locked);
    document.getElementById('totalLdInput').value = formatNumberWithComma(ld);
    document.getElementById('grandTotalWealthValue').innerText = formatNumberWithComma(finalW + ld);
    renderDeficitWarningBox();

    const listDiv = document.getElementById('savingsMonthsList'); listDiv.innerHTML = '';
    let minKeep = (appData.settings && appData.settings.activeYear) ? (appData.settings.activeYear * 12 + appData.settings.activeMonth) - 1 : 0;
    let startAbs = Math.max(realCurrentYear * 12 + realCurrentMonth, minKeep), endAbs = wealthData.asAtYear * 12 + wealthData.asAtMonth;
    if (endAbs < startAbs) { listDiv.innerHTML = `<div class="empty-state" style="margin-top:24px;">過左去既就由佢過去~ 🍃</div>`; return; }

    let html = '<div class="timeline-wrapper">';
    for (let abs = startAbs; abs <= endAbs; abs++) {
        let y = Math.floor((abs-1)/12), m = (abs-1)%12+1; initYear(y);
        let mw = wealthData.years[y].months[m], bn = appData.years[y][m].variable.find(i => i.name === "🐷 草錢"), bl = appData.years[y][m].fixed.find(i => i.name === "🐷 LD 草錢");
        let nv = mw.normalSaving !== "" ? parseCalculatedValue(mw.normalSaving) : (bn ? parseCalculatedValue(bn.amount) : 0);
        let lv = mw.ldSaving !== "" ? parseCalculatedValue(mw.ldSaving) : (bl ? parseCalculatedValue(bl.amount) : 0), tot = 0;
        if ((savingsFilter === 'all' || savingsFilter === 'normal') && mw.isNormalCounted) tot += nv;
        if ((savingsFilter === 'all' || savingsFilter === 'ld') && mw.isLdCounted) tot += lv;
        (mw.adjustments || []).forEach(a => { let t = a.type || 'normal'; if ((savingsFilter === 'all' || savingsFilter === t) && ((t === 'normal' && mw.isNormalCounted) || (t === 'ld' && mw.isLdCounted))) tot += parseCalculatedValue(a.amount); });
        let k = `${y}_${m}`; if (collapsedSavingsMonths[k] === undefined) collapsedSavingsMonths[k] = !(y === wealthData.asAtYear && m === wealthData.asAtMonth);
        let adjHtml = (mw.adjustments || []).map((a, ai) => (savingsFilter === 'all' || savingsFilter === (a.type || 'normal')) ? `<div style="display:flex; align-items:center; gap:4px; margin-bottom:4px;"><span>${a.type==='ld'?'🏠':'🐷'}</span><input type="text" style="flex:1; border:none; background:transparent; font-size:12px; font-weight:800;" value="${escapeHTML(a.name)}" onchange="updateAdjustment(${y},${m},${ai},'name',this.value)"><button class="emoji-btn" style="color:#c94a4a; font-size:12px;" onclick="deleteAdjustment(${y},${m},${ai})">🗑️</button><input type="text" inputmode="decimal" class="tabular" style="width:80px; text-align:right; border:1px solid #ebdccb; border-radius:4px; padding:2px 6px; font-size:12px;" value="${a.amount?formatNumberWithComma(parseCalculatedValue(a.amount)):''}" onchange="updateAdjustment(${y},${m},${ai},'amount',this.value)"></div>` : '').join('');
        html += `<div class="timeline-node ${collapsedSavingsMonths[k]?'':'expanded'}"><div class="timeline-dot ${abs===endAbs?'current':''}"></div><div class="timeline-content"><div class="timeline-header" onclick="toggleSavingsMonthCollapse('${k}')"><div style="display:flex; align-items:center; gap:6px;"><input type="checkbox" ${(mw.isNormalCounted||mw.isLdCounted)?'checked':''} onclick="event.stopPropagation()" onchange="toggleMonthCounted(${y},${m},this.checked)"><span style="font-size:14px; font-weight:800; color:#5a4b41;">🗓️ ${monthNames[m-1]} ${y}</span><button class="emoji-btn" style="font-size:14px;" onclick="toggleMonthPaid(${y},${m},event)">${mw.isPaid?'✅':'🔔'}</button></div><span class="tabular" style="font-size:14px; font-weight:800; color:#6B8E75;">$${formatNumberWithComma(tot)}</span></div><div class="timeline-body"><div style="display:flex; justify-content:space-between; margin-bottom:4px;"><label style="font-size:13px; font-weight:800;"><input type="checkbox" ${mw.isNormalCounted?'checked':''} onchange="toggleSavingCounted(${y},${m},'normal',this.checked)"> 🐷普通草錢</label><span class="tabular" style="font-size:12px; font-weight:800;">$${formatNumberWithComma(nv)}</span></div><div style="display:flex; justify-content:space-between; margin-bottom:8px;"><label style="font-size:13px; font-weight:800;"><input type="checkbox" ${mw.isLdCounted?'checked':''} onchange="toggleSavingCounted(${y},${m},'ld',this.checked)"> 🏠LD 草錢</label><span class="tabular" style="font-size:12px; font-weight:800;">$${formatNumberWithComma(lv)}</span></div>${adjHtml}<div style="display:flex; gap:8px; margin-top:6px;"><button style="flex:1; padding:6px; border-radius:6px; background:#f4eee3; border:none; font-size:11px; font-weight:800;" onclick="addAdjustment(${y},${m},'normal')">➕ 調整普通</button><button style="flex:1; padding:6px; border-radius:6px; background:#e8f0ea; border:none; font-size:11px; font-weight:800;" onclick="addAdjustment(${y},${m},'ld')">➕ 調整 LD</button></div></div></div></div>`;
    }
    listDiv.innerHTML = html + '</div>';
}

function renderDeficitWarningBox() {
    let box = document.getElementById('deficitWarningBox'); if (!box) return;
    let defs = [], startAbs = realCurrentYear * 12 + realCurrentMonth + 1, endAbs = Math.max(displayYear, realCurrentYear + 1) * 12 + 12;
    for (let abs = startAbs; abs <= endAbs; abs++) { let y = Math.floor((abs-1)/12), m = (abs-1)%12+1, f = getRealMonthFinancials(y, m); if (f.remaining < 0) defs.push({ y, m, amt: f.remaining }); }
    if (!defs.length) { box.style.display = 'none'; return; }
    box.innerHTML = `<div style="font-size:12px; font-weight:800; color:#a3968e; margin-bottom:8px;">🚨 未來預算赤字 (Tick 咗扣預測身家)</div>` + defs.map(d => `<label style="display:flex; justify-content:space-between; background:#fffdf9; padding:8px 12px; border-radius:8px; border:1px solid #ebdccb; margin-bottom:6px;"><span><input type="checkbox" ${(appData.deficitChecked&&appData.deficitChecked[`${d.y}_${d.m}`])?'checked':''} onchange="toggleDeficitCheck(${d.y},${d.m},this.checked)"> 🗓️ ${monthNames[d.m-1]} ${d.y}</span><span class="tabular" style="font-weight:900; color:#c94a4a;">-$${formatNumberWithComma(Math.abs(d.amt))}</span></label>`).join('');
    box.style.display = 'block';
}

function renderProjects() {
    let c = document.getElementById('projectsContainer'); if (!c) return;
    if (!appData.projects || !appData.projects.length) { c.innerHTML = `<div class="empty-state">未有設定儲蓄目標，撳上面 ➕ 加返個啦！</div>`; return; }
    c.innerHTML = appData.projects.map(p => {
        let saved = (p.history || []).reduce((s, h) => s + h.amount, 0), pct = p.targetAmount > 0 ? Math.min(100, saved / p.targetAmount * 100) : 0;
        return `<div class="project-item-line" data-id="${p.id}" style="background:linear-gradient(to right, #e8f0ea ${pct}%, #fffdf9 ${pct}%); display:flex; align-items:center; justify-content:space-between;" onclick="customPrompt('${escapeHTML(p.name)} 手動入錢：','',v=>{let a=getValidNumber(v); if(a>0){takeSnapshot(); if(!p.history)p.history=[]; p.history.push({id:generateId(),date:new Date().toISOString(),amount:a}); saveToStorage(); renderSavingsView(); showToast('💰 成功入錢');}})"><span class="drag-handle" onclick="event.stopPropagation()">≡</span><span style="flex:1; font-weight:800;">${escapeHTML(p.name)}</span><span class="tabular" style="font-size:13px; font-weight:800;">$${formatNumberWithComma(saved)} / $${formatNumberWithComma(p.targetAmount)}</span></div>`;
    }).join('');
}
window.openAddProjectModal = function() {
    showModal(`<div class="modal-title">🎯 新增儲蓄目標</div><input type="text" id="newProjName" class="modal-input" placeholder="目標名稱..." style="margin-bottom:12px;"><input type="text" id="newProjAmt" inputmode="decimal" class="modal-input tabular" placeholder="目標金額..." style="margin-bottom:16px;"><div class="modal-2x2-grid"><button class="modal-2x2-btn btn-earth-close" onclick="closeModal()">取消</button><button class="modal-2x2-btn btn-earth-primary" onclick="let n=document.getElementById('newProjName').value.trim(), a=getValidNumber(document.getElementById('newProjAmt').value); if(!n||!a)return; takeSnapshot(); appData.projects.push({id:generateId(),name:applyAutoEmoji(n),targetAmount:a,isSynced:false,history:[]}); saveToStorage(); closeModal(); renderSavingsView(); showToast('🎯 成功建立目標');">➕ 建立</button></div>`);
};

// 願望清單 Wishlist
window.toggleWlGroup = function(g) { collapsedWlGroups[g] = !collapsedWlGroups[g]; renderWishlistView(); };
window.toggleWishlistSimulate = function(id) { let i = appData.wishlist.find(x => x.id === id); if (i) { i.isSimulated = !i.isSimulated; saveToStorage(); renderAllViews(); } };
window.toggleAllWishlist = function(st) { appData.wishlist.forEach(i => i.isSimulated = st); saveToStorage(); renderAllViews(); };
window.deleteWishlistItem = function(id) { customConfirm('確定刪除此願望？', () => { takeSnapshot(); appData.wishlist = appData.wishlist.filter(i => i.id !== id); saveToStorage(); renderWishlistView(); closeModal(); showToast('🗑️ 已刪除願望'); }); };
function renderWishlistView() {
    let base = parseCalculatedValue(wealthData.baseWealth), projW = base + calculateRealTotalSaved(wlAsAtYear, wlAsAtMonth, wishlistFilter), cost = 0;
    document.getElementById('wlDashBaseAcc').innerText = formatMoney(base);
    document.getElementById('wlDashBaseWealth').innerText = formatMoney(projW);
    let c = document.getElementById('wishlistContainer');
    if (!appData.wishlist.length) { c.innerHTML = `<div class="empty-state" style="margin-top:12px;">📝 仲未有願望... 撳上面 ➕ 加返個啦！</div>`; document.getElementById('wlDashSimWealth').innerText = formatMoney(projW); return; }
    c.innerHTML = appData.wishlist.map(w => {
        let tot = w.mode === 'total' ? parseCalculatedValue(w.amountInput) : parseCalculatedValue(w.amountInput) * (w.installments || 1);
        if (w.isSimulated) cost += tot;
        let pct = tot > 0 ? Math.min(100, (w.savedAmount || 0) / tot * 100) : 0;
        return `<div class="wl-item-line ${w.isSimulated?'ticked':''}" data-id="${w.id}" style="background:linear-gradient(to right, #e8f0ea ${pct}%, #fffdf9 ${pct}%); display:flex; align-items:center; gap:8px;" onclick="toggleWishlistSimulate('${w.id}')"><span class="drag-handle" onclick="event.stopPropagation()">≡</span><input type="checkbox" ${w.isSimulated?'checked':''} onclick="event.stopPropagation(); toggleWishlistSimulate('${w.id}')"><div style="flex:1; font-weight:800;">${escapeHTML(w.name)} <span class="wl-month-tag">From ${monthNames[(w.startMonth||1)-1]}</span></div><button class="emoji-btn" style="color:#c94a4a;" onclick="event.stopPropagation(); deleteWishlistItem('${w.id}')">🗑️</button><span class="tabular" style="font-weight:900;">$${formatNumberWithComma(tot)}</span></div>`;
    }).join('');
    let sim = projW - cost, el = document.getElementById('wlDashSimWealth');
    el.innerText = formatMoney(sim); el.style.color = sim < 0 ? '#c94a4a' : '#5a4b41';
}
window.openAddWishlistModal = function() {
    let mOpts = monthNames.map((m, i) => `<option value="${i+1}" ${i+1===currentMonth?'selected':''}>${m}</option>`).join('');
    showModal(`<div class="modal-title">✨ 加入 Wishlist</div><input type="text" id="nwlName" class="modal-input" placeholder="想買咩？" style="margin-bottom:12px;"><input type="text" id="nwlAmt" inputmode="decimal" class="modal-input tabular" placeholder="金額..." style="margin-bottom:12px;"><select id="nwlMonth" style="width:100%; margin-bottom:16px;">${mOpts}</select><div class="modal-2x2-grid"><button class="modal-2x2-btn btn-earth-close" onclick="closeModal()">關閉</button><button class="modal-2x2-btn btn-earth-primary" onclick="let n=document.getElementById('nwlName').value.trim(), a=getValidNumber(document.getElementById('nwlAmt').value); if(!n||!a)return; takeSnapshot(); appData.wishlist.push({id:generateId(),group:'',name:applyAutoEmoji(n),mode:'total',amountInput:String(a),installments:1,startMonth:parseInt(document.getElementById('nwlMonth').value),startYear:wlAsAtYear,isSimulated:false,savedAmount:0,savingsHistory:[]}); saveToStorage(); renderAllViews(); closeModal(); showToast('✨ 成功加入 Wishlist');">➕ 加入</button></div>`);
};

// ================= Drag & Drop + 左右掃 (Swipe) 轉月份 =================
let draggingEl = null;
document.addEventListener('pointerdown', e => { let h = e.target.closest('.drag-handle'); if (h) { e.preventDefault(); draggingEl = h.closest('.budget-item') || h.closest('.wl-item-line') || h.closest('.project-item-line') || h.closest('.card-item-line'); if (draggingEl) { draggingEl.style.opacity = '0.4'; draggingEl.style.transform = 'scale(0.98)'; } } });
document.addEventListener('pointermove', e => {
    if (!draggingEl) return; e.preventDefault();
    let t = document.elementFromPoint(e.clientX, e.clientY), ti = t && (t.closest('.budget-item') || t.closest('.wl-item-line') || t.closest('.project-item-line') || t.closest('.card-item-line'));
    if (ti && ti !== draggingEl && ti.parentElement === draggingEl.parentElement) {
        let r = ti.getBoundingClientRect(); ti.parentElement.insertBefore(draggingEl, e.clientY < r.top + r.height / 2 ? ti : ti.nextElementSibling);
    }
});
document.addEventListener('pointerup', () => {
    if (!draggingEl) return; draggingEl.style.opacity = '1'; draggingEl.style.transform = 'none'; takeSnapshot();
    if (draggingEl.classList.contains('budget-item')) {
        let box = draggingEl.closest('.category-box'), tid = box.id.replace('cat-', ''), ids = Array.from(box.querySelector('.item-list').children).map(el => el.getAttribute('data-id')).filter(Boolean);
        let cur = appData.years[displayYear][currentMonth][tid]; appData.years[displayYear][currentMonth][tid] = [...ids.map(id => cur.find(i => i.id === id)).filter(Boolean), ...cur.filter(i => !ids.includes(i.id))];
    } else if (draggingEl.classList.contains('card-item-line')) {
        appData.cards = Array.from(document.querySelectorAll('#cardListContainer .card-item-line')).map(el => el.getAttribute('data-card'));
    }
    saveToStorage(); draggingEl = null; if (currentView === 'budget') refreshData();
});

let touchStartX = 0, touchStartY = 0;
document.addEventListener('touchstart', e => { touchStartX = e.changedTouches[0].screenX; touchStartY = e.changedTouches[0].screenY; }, { passive: true });
document.addEventListener('touchend', e => {
    if (document.querySelector('.modal-overlay.show') || e.target.closest('.month-scroll-container') || e.target.closest('.item-actions-grid')) return;
    let dx = touchStartX - e.changedTouches[0].screenX, dy = touchStartY - e.changedTouches[0].screenY;
    if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy)) shiftMonthBySwipe(dx > 0 ? 1 : -1);
}, { passive: true });

function shiftMonthBySwipe(offset) {
    let baseY = (appData.settings && appData.settings.activeYear) ? appData.settings.activeYear : realCurrentYear, baseM = (appData.settings && appData.settings.activeMonth) ? appData.settings.activeMonth : realCurrentMonth;
    let minKeepAbs = (baseY * 12 + baseM) - 1;
    if (currentView === 'budget') {
        let abs = displayYear * 12 + currentMonth + offset; if (abs < minKeepAbs) return;
        displayYear = Math.floor((abs-1)/12); currentMonth = (abs-1)%12+1; saveToStorage(); initYear(displayYear); switchView('budget');
    } else if (currentView === 'savings') {
        let abs = wealthData.asAtYear * 12 + wealthData.asAtMonth + offset; if (abs < minKeepAbs) return;
        wealthData.asAtYear = Math.floor((abs-1)/12); wealthData.asAtMonth = (abs-1)%12+1; wlAsAtYear = wealthData.asAtYear; wlAsAtMonth = wealthData.asAtMonth; saveToStorage(); renderAllViews();
    } else if (currentView === 'wishlist') {
        let abs = wlAsAtYear * 12 + wlAsAtMonth + offset; if (abs < minKeepAbs) return;
        wlAsAtYear = Math.floor((abs-1)/12); wlAsAtMonth = (abs-1)%12+1; wealthData.asAtYear = wlAsAtYear; wealthData.asAtMonth = wlAsAtMonth; renderAllViews();
    }
    let ac = document.getElementById(currentView + 'View');
    if (ac) { ac.classList.remove('slide-in-right', 'slide-in-left'); void ac.offsetWidth; ac.classList.add(offset > 0 ? 'slide-in-right' : 'slide-in-left'); }
}

// ================= 🚀 啟動 =================
initCoreShell('#fffdf9');
loadCoreData();
if (pruneOldMonths(true)) saveToStorage();
switchView('budget');
