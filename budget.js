/* =========================================================
   Budget Engine — 記帳、卡數、轉帳 Checklist、草錢、金庫、願望
   ========================================================= */
let currentView = 'budget', savingsFilter = 'normal', wishlistFilter = 'all', ledgerViewMode = 'date', savingsTabMode = 'timeline';
let collapsedCats = { income: false, variable: false, fixed: false };
let collapsedLedgerCards = {}, collapsedSavingsMonths = {}, collapsedWlGroups = {};
let isAllSavingsMonthsExpanded = false, editingLedgerId = null, isReturningToStatement = false;
const installmentRegex = /^(.*)\s*\((\d+)\/(\d+)\)$/;
let syncTempData = {};

function curData() { if (!appData.years[displayYear]) initYear(displayYear); return appData.years[displayYear][currentMonth]; }
function calcWlPerMonthAmt(amt, mode, inst) { let r = parseCalculatedValue(amt), p = parseInt(inst) || 1; return mode === 'total' ? r / p : r; }

function applyAutoEmoji(str) {
    let t = str.trim();
    if (/^[\p{Emoji}]/u.test(t)) return t;
    if (!appData.categories || appData.categories.length === 0) appData.categories = JSON.parse(JSON.stringify(defaultCategories));
    let low = t.toLowerCase();
    for (let c of appData.categories) {
        let kws = (c.keywords || "").split(',').map(k => k.trim().toLowerCase()).filter(Boolean);
        for (let kw of kws) if (low.includes(kw)) return c.emoji + " " + t;
    }
    return t;
}

function parseSmartInput(val) {
    let im = val.match(/\s*(\(\d+\/\d+\))/), instTag = im ? im[1] : "";
    let txt = val.replace(/\s*\(\d+\/\d+\)/, '').trim();
    let nm = txt.match(/(?:^|\s)(\d+(?:\.\d+)?(?:[+\-*/]\d+(?:\.\d+)?)*)(?=\s|$)/);
    if (nm) {
        let c = getValidNumber(nm[1]);
        if (c !== null && c > 0) return { name: txt.replace(nm[0], ' ').replace(/\s+/g, ' ').trim(), amt: c, instTag };
    }
    return { name: val, amt: null, instTag };
}

function parseLedgerSmartInput(val) {
    let matchedCard = null, wordToRemove = "", parts = val.toLowerCase().split(/\s+/);
    if (appData.cards) {
        for (let c of appData.cards) {
            let a = appData.cardAliases && appData.cardAliases[c] ? appData.cardAliases[c].toLowerCase() : "";
            if (a && parts.includes(a)) { matchedCard = c; wordToRemove = a; break; }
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
    let p = parseSmartInput(s);
    return { name: p.name, amt: p.amt, card: matchedCard };
}

// ================= 自動結轉並清理舊月份 =================
window.pruneOldMonths = function(silent = true) {
    if (!appData.settings || !appData.settings.activeYear || !appData.settings.activeMonth) return false;
    let activeAbs = appData.settings.activeYear * 12 + appData.settings.activeMonth;
    let minKeepAbs = activeAbs - 1, changed = false;

    Object.keys(appData.years || {}).forEach(yStr => {
        let y = parseInt(yStr);
        if (!appData.years[y]) return;
        Object.keys(appData.years[y]).forEach(mStr => {
            let m = parseInt(mStr), abs = y * 12 + m;
            if (abs >= minKeepAbs) return;
            let mData = appData.years[y][m];
            if (mData) {
                let dateLabel = `${monthNames[m - 1]} ${y}`, isoEnd = `${y}-${String(m).padStart(2, '0')}-28`;
                (appData.vaults || []).forEach(v => {
                    if (v.status === 'closed') return;
                    if (!v.history) v.history = [];
                    ['income', 'variable', 'fixed'].forEach(t => {
                        (mData[t] || []).forEach(item => {
                            let amt = parseCalculatedValue(item.amount); if (amt === 0) return;
                            let clean = item.name.replace(/\s*\(\d+\/\d+\)$/, '').trim();
                            let byName = v.linkedItemName && clean.includes(v.linkedItemName), byId = item.vaultId === v.id;
                            let ig = v.ignoredMonths && v.ignoredMonths.includes(`${y}_${m}_${item.id}`);
                            if ((byName || byId) && !ig) {
                                v.history.push({ id: 'cf_' + generateId(), date: dateLabel, amt: (byId && item.vaultAction === 'deduct') ? -Math.abs(amt) : Math.abs(amt), note: `結轉: ${item.name}`, isIgnored: false });
                            }
                        });
                    });
                });
                (appData.projects || []).forEach(proj => {
                    if (!proj.isSynced) return;
                    let baseName = proj.name.replace('草錢project:', '').trim();
                    if (abs < (proj.startYear || 2000) * 12 + (proj.startMonth || 1)) return;
                    if (!proj.history) proj.history = [];
                    ['variable', 'fixed'].forEach(t => {
                        (mData[t] || []).forEach(item => {
                            if (item.name.replace(/\s*\(\d+\/\d+\)$/, '').replace('草錢project:', '').trim() === baseName) {
                                let vAmt = parseCalculatedValue(item.amount);
                                if (vAmt > 0) proj.history.push({ id: 'cf_' + generateId(), date: isoEnd, amount: vAmt });
                            }
                        });
                    });
                });
                delete appData.years[y][m]; changed = true;
            }
        });
        if (Object.keys(appData.years[y]).length === 0) delete appData.years[y];
    });

    if (appData.ledger && appData.ledger.length > 0) {
        let oldLen = appData.ledger.length;
        appData.ledger = appData.ledger.filter(l => (l.year * 12 + l.month) >= minKeepAbs);
        if (appData.ledger.length !== oldLen) changed = true;
    }
    ['cardBalances', 'cardPaid', 'deficitChecked'].forEach(dk => {
        if (!appData[dk]) return;
        Object.keys(appData[dk]).forEach(k => {
            let p = k.split('_'), ky = parseInt(p[0]), km = parseInt(p[1]);
            if (!isNaN(ky) && !isNaN(km) && (ky * 12 + km) < minKeepAbs) { delete appData[dk][k]; changed = true; }
        });
    });
    Object.keys(wealthData.years || {}).forEach(yStr => {
        let y = parseInt(yStr);
        if (!wealthData.years[y] || !wealthData.years[y].months) return;
        Object.keys(wealthData.years[y].months).forEach(mStr => {
            if ((y * 12 + parseInt(mStr)) < minKeepAbs) { delete wealthData.years[y].months[parseInt(mStr)]; changed = true; }
        });
        if (Object.keys(wealthData.years[y].months).length === 0) delete wealthData.years[y];
    });
    if (changed && !silent) showToast('已自動結轉並清理舊月份');
    return changed;
};

// ================= 頂部 Pills & View 切換 =================
function createPills(containerId, activeYear, activeMonth, onClickCb) {
    const c = document.getElementById(containerId); if (!c) return;
    c.innerHTML = '';
    let baseY = (appData.settings && appData.settings.activeYear) ? appData.settings.activeYear : realCurrentYear;
    let baseM = (appData.settings && appData.settings.activeMonth) ? appData.settings.activeMonth : realCurrentMonth;
    let minKeepAbs = (baseY * 12 + baseM) - 1;
    let maxShowAbs = Math.max(realCurrentYear + 1, baseY + 1) * 12 + 12;

    for (let abs = minKeepAbs; abs <= maxShowAbs; abs++) {
        let y = Math.floor((abs - 1) / 12), m = (abs - 1) % 12 + 1;
        const btn = document.createElement('button');
        btn.className = `month-pill ${(y === activeYear && m === activeMonth) ? 'active' : ''}`;
        let marker = (y === realCurrentYear && m === realCurrentMonth) ? `<span style="color:var(--brick);">•</span>` : '';
        let lbl = (m === 1 || abs === minKeepAbs) ? `<span style="font-size:10px; color:var(--text-muted); margin-right:2px;">${y}</span>${monthNames[m - 1]}` : monthNames[m - 1];
        btn.innerHTML = `${marker}${lbl}`;
        btn.onclick = () => onClickCb(y, m, btn);
        c.appendChild(btn);
    }
    setTimeout(() => { let a = c.querySelector('.active'); if (a) a.scrollIntoView({ behavior: 'auto', block: 'nearest', inline: 'center' }); }, 40);
}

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
    let curY = mode === 'budget' ? displayYear : (mode === 'savings' ? wealthData.asAtYear : wlAsAtYear);
    let curM = mode === 'budget' ? currentMonth : (mode === 'savings' ? wealthData.asAtMonth : wlAsAtMonth);
    let baseY = (appData.settings && appData.settings.activeYear) ? appData.settings.activeYear : realCurrentYear;
    let baseM = (appData.settings && appData.settings.activeMonth) ? appData.settings.activeMonth : realCurrentMonth;
    let minAbs = Math.min((baseY * 12 + baseM) - 1, curY * 12 + curM);
    let maxAbs = Math.max(realCurrentYear + 1, baseY + 1) * 12 + 12;
    let ymOpts = '';
    for (let abs = minAbs; abs <= maxAbs; abs++) {
        let y = Math.floor((abs - 1) / 12), m = (abs - 1) % 12 + 1;
        ymOpts += `<option value="${y}_${m}" ${(y === curY && m === curM) ? 'selected' : ''}>${monthNames[m - 1]} ${y}</option>`;
    }
    showModal(`<div class="modal-title">Go To</div><div style="margin-bottom:20px;"><select id="gotoYM" class="modal-select" style="width:100%; text-align:center;">${ymOpts}</select></div><div class="modal-2x2-grid" style="margin-top:0;"><button class="modal-2x2-btn btn-earth-close" onclick="closeModal()">取消</button><button class="modal-2x2-btn btn-earth-primary" onclick="execGoTo('${mode}')">跳轉</button></div>`);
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
        document.getElementById(v + 'View').style.display = (v === view) ? 'flex' : 'none';
        document.getElementById('header-' + v).classList.toggle('active-header', v === view);
        document.getElementById('nav' + v.charAt(0).toUpperCase() + v.slice(1)).classList.toggle('active', v === view);
    });
    document.getElementById('fabLedger').style.display = (view === 'budget') ? 'flex' : 'none';
    if (view === 'wishlist') setWishlistFilter(savingsFilter);
    renderAllViews();
};

function renderAllViews() {
    renderAllHeaders();
    if (currentView === 'budget') { updateAutoCardSum(); renderLists(); }
    else if (currentView === 'savings' && typeof renderSavingsView === 'function') renderSavingsView();
    else if (currentView === 'wishlist' && typeof renderWishlistView === 'function') renderWishlistView();
}
window.onPageRender = renderAllViews;

// ================= 記帳主頁 Dashboard & 列表 =================
window.toggleCategory = function(type) { collapsedCats[type] = !collapsedCats[type]; document.getElementById('cat-' + type).classList.toggle('collapsed', collapsedCats[type]); };
window.toggleCatActions = function(type) { let el = document.getElementById('cat-actions-' + type); if (el) el.style.display = el.style.display === 'none' ? 'flex' : 'none'; };
window.toggleItemActions = function(id) { let el = document.getElementById('actions_' + id); if (el) el.style.display = el.style.display === 'none' ? 'flex' : 'none'; };
window.toggleItemPaid = function(type, id) { takeSnapshot(); let it = curData()[type].find(i => i.id === id); if (it) it.isPaid = !it.isPaid; saveToStorage(); renderLists(); };

window.openProgressSettings = function() {
    showModal(`<div class="modal-title">防爆錶設定</div><div style="font-size:13px; font-weight:600; margin-bottom:6px;">橙色警告 (%)</div><input type="number" id="progWarn" class="modal-input tabular" value="${progressSettings.warning}" style="margin-bottom:14px;"><div style="font-size:13px; font-weight:600; margin-bottom:6px;">紅色赤字 (%)</div><input type="number" id="progDanger" class="modal-input tabular" value="${progressSettings.danger}" style="margin-bottom:20px;"><div class="modal-2x2-grid"><button class="modal-2x2-btn btn-earth-close" onclick="closeModal()">取消</button><button class="modal-2x2-btn btn-earth-primary" onclick="saveProgressSettings()">儲存</button></div>`);
};
window.saveProgressSettings = function() { progressSettings.warning = parseInt(document.getElementById('progWarn').value) || 80; progressSettings.danger = parseInt(document.getElementById('progDanger').value) || 100; saveToStorage(); closeModal(); refreshData(); showToast('已儲存設定'); };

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

    let activeAbs = (appData.settings.activeYear || realCurrentYear) * 12 + (appData.settings.activeMonth || realCurrentMonth);
    let isClosed = (displayYear * 12 + currentMonth) < activeAbs;

    const remEl = document.getElementById('remainingValue'), dashRow = document.querySelector('.dash-row-mini');
    if (remEl && dashRow) {
        let ovBtn = `<button class="emoji-btn" style="font-size:13px; margin-left:4px;" onclick="openTransferOverview()" title="轉帳 Checklist">🏦</button>`;
        dashRow.innerHTML = `<div style="display:flex; align-items:center; gap:4px;">${remaining < 0 ? '扣身家' : '預算仲剩'} <button class="emoji-btn" style="font-size:12px;" onclick="openProgressSettings()">⚙️</button>${ovBtn}</div>`;
        remEl.innerText = remaining < 0 ? `-$${formatNumberWithComma(Math.abs(remaining))}` : `$${formatNumberWithComma(remaining)}`;
        remEl.style.color = remaining < 0 ? 'var(--brick)' : 'var(--sage)';
    }

    let qt = document.querySelector('.quota-text');
    if (qt) {
        let ext = totalIncome - totalFixed - totalSpend;
        let savTxt = ext >= 0 ? `極限可草 <b class="serif-num" style="color:var(--sage); font-size:13px;">$${formatNumberWithComma(ext)}</b>` : `極限可草 $0 · 扣身家 <b class="serif-num" style="color:var(--brick);">-$${formatNumberWithComma(Math.abs(ext))}</b>`;
        let tickHtml = isClosed
            ? `<div style="position:absolute; bottom:12px; right:12px; font-size:11px; font-weight:700; color:var(--sage); cursor:pointer;" onclick="promptUndoMasterMonthTick(${displayYear}, ${currentMonth})">Settled ✓</div>`
            : `<label style="position:absolute; bottom:12px; right:12px; display:flex; align-items:center; gap:4px; font-size:11px; color:var(--text-muted); cursor:pointer;">Settle <input type="checkbox" style="width:14px; height:14px; margin:0;" onclick="event.preventDefault(); handleMasterMonthTick()"></label>`;
        let banner = isClosed ? `<div style="position:absolute; top:-10px; left:50%; transform:translateX(-50%); background:var(--bg-sub); color:var(--text-sub); padding:1px 10px; border-radius:3px; font-size:10px; font-weight:600; border:1px solid var(--border);">歷史帳目</div>` : '';
        qt.innerHTML = `${banner}浮動 ${formatNumberWithComma(manualVar)} · 卡數 ${formatNumberWithComma(cardTotal)}<br>${savTxt}${tickHtml}`;
    }

    let bubble = document.getElementById('mainSavingsBubble');
    if (bubble) {
        let hasT = md.lockedSavingsTarget !== undefined, diff = hasT ? actualSavings - md.lockedSavingsTarget : 0, isNeg = hasT && diff < 0;
        let tTxt = hasT ? `目標 $${formatNumberWithComma(md.lockedSavingsTarget)}` : '未鎖定目標';
        let dTxt = hasT ? (diff < 0 ? `-$${formatNumberWithComma(Math.abs(diff))}` : (diff > 0 ? `+$${formatNumberWithComma(diff)}` : '達標')) : '隨心草';
        bubble.classList.toggle('negative', isNeg);
        bubble.innerHTML = `<span class="savings-bubble-title">${tTxt}</span><div style="display:flex; justify-content:space-between; width:100%; align-items:baseline; gap:8px;"><span class="savings-bubble-val" style="color:${isNeg ? 'var(--brick)' : 'var(--sage)'};">$${formatNumberWithComma(actualSavings)}</span><span style="font-size:10px; font-weight:700; color:${isNeg ? 'var(--brick)' : 'var(--text-muted)'};">${dTxt}</span></div>`;
    }

    document.getElementById('totalIncome').innerText = formatMoney(totalIncome);
    document.getElementById('totalVariable').innerText = formatMoney(totalVariable);
    document.getElementById('totalFixed').innerText = formatMoney(totalFixed);
    let card = document.getElementById('mainDashboardCard');
    card.classList.remove('deficit', 'warning-state');
    if (bgState === 'warning') card.classList.add('warning-state');
    else if (bgState === 'deficit') card.classList.add('deficit');
}

function renderCategoryList(type, list, elId) {
    const c = document.getElementById(elId); c.innerHTML = '';
    if (list.length === 0 || (type === 'variable' && list.length === 1 && list[0].name === "💳 卡數")) {
        c.innerHTML = `<div class="empty-state">尚未有紀錄<br><button class="btn-header-icon" style="margin-top:8px;" onclick="addNewItem('${type}')">+ 新增項目</button></div>`;
    }
    list.forEach((item, index) => {
        const div = document.createElement('div'); div.className = 'budget-item'; div.setAttribute('data-id', item.id);
        let dispAmt = item.amount, comp = parseCalculatedValue(item.amount);
        if (comp !== 0 && !item.amount.toString().includes('+') && !item.amount.toString().includes('-')) dispAmt = formatNumberWithComma(comp);
        let faded = item.isPaid ? 'opacity:0.4; text-decoration:line-through;' : '';

        if (type === 'variable' && item.name === "💳 卡數") {
            div.innerHTML = `<div class="item-row-top" style="${faded} cursor:pointer;" onclick="openLedgerStatement()"><span style="width:16px;"></span><div class="item-name-input-container"><span style="font-size:13px; font-weight:600;">${item.isPaid ? '✅' : '💳'} 卡數</span></div><button class="emoji-btn">⋯</button><input type="text" class="item-val-input locked-val tabular" value="${dispAmt || '0'}" readonly disabled></div>`;
            return c.appendChild(div);
        }

        let cleanName = item.name.replace(/\s*\(\d+\/\d+\)$/, '').trim();
        let boundVault = (appData.vaults || []).find(v => v.status !== 'closed' && v.linkedItemName && cleanName === v.linkedItemName);
        let extraTag = '';
        if (boundVault) extraTag = `<span class="inline-tag synced-tag">🔗 ${escapeHTML(boundVault.name)}</span>`;
        else if (item.vaultId) {
            let v = (appData.vaults || []).find(x => x.id === item.vaultId);
            if (v) extraTag = `<span class="inline-tag countdown-tag" onclick="event.stopPropagation(); openVaultPicker('${type}', ${index})">🏦 ${escapeHTML(v.name)}</span>`;
        }
        let lockBtn = (type === 'variable' && item.name === "🐷 草錢")
            ? `<button class="emoji-btn" style="font-size:11px;" onclick="event.stopPropagation(); lockSavingsTarget('${item.id}')">${curData().lockedSavingsTarget !== undefined ? '🎯' : '🔒'}</button>` : '';
        let transferBtn = (item.name !== '🐷 草錢' && item.name !== '💳 卡數')
            ? (item.isTransferred ? `<button class="btn-icon" onclick="revertTransferFromCard('${type}', ${index})">撤銷轉卡</button>` : `<button class="btn-icon" onclick="openTransferToCardModal('${type}', ${index})">轉卡數</button>`) : '';
        let vaultBtn = (!boundVault && item.name !== '💳 卡數') ? `<button class="btn-icon" onclick="openVaultPicker('${type}', ${index})">金庫</button>` : '';

        div.innerHTML = `<div style="${item.isTransferred ? 'opacity:0.45;' : faded}">
            <div class="item-row-top" onclick="toggleItemActions('${item.id}')">
                <span class="drag-handle" onclick="event.stopPropagation()">≡</span>
                <input type="checkbox" style="margin-right:4px;" ${item.isPaid ? 'checked' : ''} onclick="event.stopPropagation()" onchange="toggleItemPaid('${type}', '${item.id}')">
                <div class="item-name-input-container">
                    <input type="text" id="name_${item.id}" class="item-name-input" value="${escapeHTML(item.name)}" onchange="updateItemName('${type}', ${index}, this.value)" onclick="event.stopPropagation()" ${item.isTransferred ? 'readonly disabled' : ''}>${lockBtn}${extraTag}
                </div>
                <button class="emoji-btn" onclick="event.stopPropagation(); toggleItemActions('${item.id}')">⋯</button>
                <input type="text" inputmode="none" id="amt_${item.id}" class="item-val-input tabular ${item.isTransferred ? 'locked-val' : ''}" placeholder="0" value="${item.isTransferred ? '0' : dispAmt}" onchange="updateItemAmount('${type}', ${index}, this.value)" onclick="event.stopPropagation()" ${item.isTransferred ? 'readonly disabled' : ''}>
            </div>
            <div class="item-actions-grid" id="actions_${item.id}" style="display:none;" onclick="event.stopPropagation()">
                <button class="btn-icon" onclick="copySingleItemFromLastMonth('${type}', ${index})">Copy上月</button>
                <button class="btn-icon" onclick="duplicateItem('${type}', ${index})">複製</button>
                <button class="btn-icon" onclick="openItemSyncModal('${type}', ${index})">同步/分期</button>
                ${vaultBtn}${transferBtn}
                <button class="btn-icon" style="color:var(--brick);" onclick="openNormalDeleteModal('${type}', ${index})">刪除</button>
            </div>
        </div>`;
        c.appendChild(div);
    });
}

window.lockSavingsTarget = function(id) {
    takeSnapshot(); let md = curData(), it = md.variable.find(i => i.id === id);
    if (it) {
        if (md.lockedSavingsTarget !== undefined) { delete md.lockedSavingsTarget; showToast('已解除鎖定'); }
        else { md.lockedSavingsTarget = parseCalculatedValue(it.amount); showToast('已鎖定草錢目標'); }
        saveToStorage(); renderLists();
    }
};
window.updateItemName = function(type, idx, val) {
    takeSnapshot(); let it = curData()[type][idx], p = parseSmartInput(val.trim());
    if (p.amt !== null) { it.name = applyAutoEmoji(p.name) + (p.instTag ? ` ${p.instTag}` : ""); it.amount = formatNumberWithComma(p.amt); saveToStorage(); renderLists(); return; }
    it.name = applyAutoEmoji(val.trim()); saveToStorage(); refreshData();
};
window.updateItemAmount = function(type, idx, val) {
    let n = getValidNumber(val); if (n === null) return;
    takeSnapshot(); curData()[type][idx].amount = val.toString().trim() === "" ? "" : formatNumberWithComma(n);
    saveToStorage(); renderLists();
};
window.addNewItem = function(type) {
    takeSnapshot(); curData()[type].push({ id: generateId(), name: "", amount: "" }); saveToStorage(); renderLists();
    let inputs = document.querySelectorAll(`#${type}List .item-name-input`);
    if (inputs.length) inputs[inputs.length - 1].focus();
};
window.duplicateItem = function(type, idx) { takeSnapshot(); let it = curData()[type][idx]; curData()[type].push({ ...it, id: generateId(), name: it.name + " (複製)" }); saveToStorage(); renderLists(); showToast('已複製'); };
window.copySingleItemFromLastMonth = function(type, idx) {
    let ly = currentMonth === 1 ? displayYear - 1 : displayYear, lm = currentMonth === 1 ? 12 : currentMonth - 1;
    if (!appData.years[ly] || !appData.years[ly][lm]) return customAlert('上個月無紀錄');
    let cur = curData()[type][idx], match = appData.years[ly][lm][type].find(i => i.name === cur.name);
    if (!match || !match.amount) return customAlert('上個月搵唔到此項目金額');
    takeSnapshot(); cur.amount = match.amount; saveToStorage(); renderLists(); showToast('已 Copy 上月');
};
window.copyCustomItemsFromLastMonth = function(type) {
    let ly = currentMonth === 1 ? displayYear - 1 : displayYear, lm = currentMonth === 1 ? 12 : currentMonth - 1;
    if (!appData.years[ly] || !appData.years[ly][lm]) return customAlert('上個月無紀錄');
    let baseLen = type === 'income' ? defaultIncome.length : (type === 'variable' ? defaultVariableExpenses.length : defaultFixedExpenses.length);
    let items = appData.years[ly][lm][type].slice(baseLen).filter(i => !installmentRegex.test(i.name));
    if (!items.length) return customAlert('上個月無額外項目');
    takeSnapshot(); items.forEach(i => curData()[type].push({ ...i, id: generateId() })); saveToStorage(); renderLists(); showToast('已複製上月項目');
};

// ================= 月結 Settle & 解除 =================
window.handleMasterMonthTick = function() {
    customConfirm(`確定結算 <b>${monthNames[currentMonth - 1]} ${displayYear}</b>？<br>結算後會自動進入下個月並清理舊帳。`, execMasterMonthTick);
};
window.execMasterMonthTick = function() {
    takeSnapshot();
    let nm = currentMonth === 12 ? 1 : currentMonth + 1, ny = currentMonth === 12 ? displayYear + 1 : displayYear;
    appData.settings.activeMonth = nm; appData.settings.activeYear = ny;
    defaultYear = ny; defaultMonth = nm; displayYear = ny; currentMonth = nm; wlAsAtYear = ny; wlAsAtMonth = nm; wealthData.asAtYear = ny; wealthData.asAtMonth = nm;
    pruneOldMonths(true); saveToStorage(); initYear(ny); switchView('budget');
    showToast(`已進入 ${monthNames[nm - 1]} ${ny}`);
};
window.promptUndoMasterMonthTick = function(y, m) {
    customConfirm(`確定將 <b>${monthNames[m - 1]} ${y}</b> 重新設為本期月份？`, () => {
        takeSnapshot(); appData.settings.activeMonth = m; appData.settings.activeYear = y;
        defaultYear = y; defaultMonth = m; displayYear = y; currentMonth = m; wlAsAtYear = y; wlAsAtMonth = m; wealthData.asAtYear = y; wealthData.asAtMonth = m;
        saveToStorage(); initYear(y); switchView('budget'); showToast(`已返回 ${monthNames[m - 1]} ${y}`);
    });
};

// ================= 卡數 Ledger（單一 Dropdown + ◀ ▶ + 手動鎖定） =================
function updateAutoCardSum() {
    if (!appData.ledger) appData.ledger = []; if (!appData.cardBalances) appData.cardBalances = {};
    for (let y in appData.years) {
        for (let m = 1; m <= 12; m++) {
            if (!appData.years[y][m]) continue;
            let entries = appData.ledger.filter(l => l.month === m && l.year === parseInt(y)), cg = {};
            entries.forEach(l => { if (!cg[l.card]) cg[l.card] = []; cg[l.card].push(l); });
            Object.keys(appData.cardBalances).forEach(k => { let p = k.split('_'); if (p.length === 3 && parseInt(p[0]) === parseInt(y) && parseInt(p[1]) === m && !cg[p[2]]) cg[p[2]] = []; });
            let total = 0;
            Object.keys(cg).forEach(c => { let ms = cg[c].reduce((s, l) => s + l.amount, 0), bal = appData.cardBalances[`${y}_${m}_${c}`]; total += (bal !== undefined && bal > ms) ? bal : ms; });
            let ci = appData.years[y][m].variable.find(i => i.name === "💳 卡數");
            if (ci) ci.amount = total === 0 ? "" : formatNumberWithComma(total);
        }
    }
}

window.ldgMonthLocked = false;
window.setLedgerYM = function(y, m) { let s = document.getElementById('ldgYM'); if (!s) return; let v = `${y}_${m}`; if (!Array.from(s.options).some(o => o.value === v)) s.add(new Option(`${monthNames[m - 1]} ${y}`, v)); s.value = v; };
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
window.selectLedgerCard = function(c) {
    document.getElementById('ldgCard').value = c;
    document.querySelectorAll('.ldg-card-pill').forEach(el => { el.style.background = 'var(--bg-sub)'; el.style.color = 'var(--text-muted)'; });
    let act = document.getElementById('ldg-pill-' + c.replace(/\s+/g, ''));
    if (act) { act.style.background = '#E6DDD0'; act.style.color = 'var(--text-main)'; act.style.borderColor = 'var(--accent)'; }
    recalcLedgerCycle();
};
window.openAddLedgerModal = function(fromStmt = false, editId = null) {
    isReturningToStatement = fromStmt; editingLedgerId = editId;
    let today = new Date(), iso = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
    let preY = fromStmt ? displayYear : (appData.settings.activeYear || realCurrentYear);
    let preM = fromStmt ? currentMonth : (appData.settings.activeMonth || realCurrentMonth);
    let defCard = appData.defaultCard || (appData.cards && appData.cards[0]) || '', preName = "", preAmt = "", preRem = "";
    window.ldgMonthLocked = !!(editId || fromStmt);
    if (editId) {
        let it = appData.ledger.find(l => l.id === editId);
        if (it) { iso = it.isoDate || iso; preM = it.month; preY = it.year; defCard = it.card; preName = it.name; preAmt = formatNumberWithComma(it.amount); preRem = it.remark || ""; }
    }
    let actY = appData.settings.activeYear || realCurrentYear, actM = appData.settings.activeMonth || realCurrentMonth;
    let minAbs = Math.min(actY * 12 + actM, preY * 12 + preM), maxAbs = Math.max(realCurrentYear + 1, actY + 1, preY) * 12 + 12;
    window.ldgMinAbs = minAbs;
    let ymOpts = '';
    for (let abs = minAbs; abs <= maxAbs; abs++) {
        let y = Math.floor((abs - 1) / 12), m = (abs - 1) % 12 + 1;
        ymOpts += `<option value="${y}_${m}" ${(y === preY && m === preM) ? 'selected' : ''}>${monthNames[m - 1]} ${y}</option>`;
    }
    let cPills = (appData.cards || []).map(c => {
        let al = appData.cardAliases && appData.cardAliases[c] ? appData.cardAliases[c].toUpperCase() : c.substring(0, 4).toUpperCase();
        return `<button class="ldg-card-pill" id="ldg-pill-${escapeHTML(c.replace(/\s+/g, ''))}" style="padding:7px 4px; background:var(--bg-sub); color:var(--text-muted); border:1px solid var(--border); border-radius:3px; font-size:11px; font-weight:700; cursor:pointer; flex:1 1 20%;" onclick="selectLedgerCard('${escapeHTML(c)}')">${escapeHTML(al)}</button>`;
    }).join('');

    showModal(`<div class="modal-title">Record 卡數</div>
        <div style="position:relative; border:1px solid var(--border); border-radius:4px; background:var(--bg-card); display:flex; align-items:center; justify-content:center; height:36px; margin-bottom:10px;"><span id="ldgDateText" style="font-size:13px; font-weight:600;">${formatDateStr(iso)}</span><input type="date" id="ldgDate" value="${iso}" style="position:absolute; inset:0; opacity:0; cursor:pointer;" onchange="handleLedgerDateChange(this.value)"></div>
        <div style="display:flex; align-items:center; gap:6px; margin-bottom:12px;">
            <button type="button" class="modal-btn" style="margin:0; width:38px; height:36px; padding:0;" onclick="shiftLedgerYM(-1)">◀</button>
            <select id="ldgYM" style="flex:1; text-align:center;" onchange="window.ldgMonthLocked=true;">${ymOpts}</select>
            <button type="button" class="modal-btn" style="margin:0; width:38px; height:36px; padding:0;" onclick="shiftLedgerYM(1)">▶</button>
        </div>
        <input type="text" id="ldgName" class="modal-input" placeholder="項目名稱..." value="${escapeHTML(preName)}" style="margin-bottom:12px;" autocomplete="off">
        <input type="hidden" id="ldgCard" value="${escapeHTML(defCard)}">
        <div style="display:flex; flex-wrap:wrap; gap:6px; margin-bottom:14px;">${cPills}</div>
        <input type="text" id="ldgAmt" inputmode="none" class="modal-input tabular" placeholder="$ 金額..." value="${preAmt}" style="margin-bottom:10px;">
        <input type="text" id="ldgRemark" class="modal-input" placeholder="備註 (Optional)..." value="${escapeHTML(preRem)}" style="margin-bottom:12px;">
        <div class="modal-2x2-grid"><button class="modal-2x2-btn btn-earth-close" onclick="openGlobalSetBalanceModal(${fromStmt})">入 Balance</button><button class="modal-2x2-btn btn-earth-primary" onclick="execAddLedger()">${editId ? '儲存' : '記低'}</button></div>`);
    setTimeout(() => selectLedgerCard(defCard), 40);
};
window.execAddLedger = function() {
    let p = parseLedgerSmartInput(document.getElementById('ldgName').value);
    if (p.amt !== null) { document.getElementById('ldgAmt').value = formatNumberWithComma(p.amt); document.getElementById('ldgName').value = applyAutoEmoji(p.name); }
    else document.getElementById('ldgName').value = applyAutoEmoji(document.getElementById('ldgName').value);
    let rd = document.getElementById('ldgDate').value, [y, m] = document.getElementById('ldgYM').value.split('_').map(Number);
    let name = document.getElementById('ldgName').value.trim(), card = document.getElementById('ldgCard').value, num = getValidNumber(document.getElementById('ldgAmt').value), rem = document.getElementById('ldgRemark').value.trim();
    if (!name || num === null || num <= 0) return customAlert('請輸入項目同有效金額');
    takeSnapshot(); initYear(y);
    if (editingLedgerId) {
        let e = appData.ledger.find(l => l.id === editingLedgerId);
        if (e) Object.assign(e, { isoDate: rd, date: formatDateStr(rd), month: m, year: y, name, card, amount: num, remark: rem });
        editingLedgerId = null;
    } else appData.ledger.push({ id: generateId(), isoDate: rd, date: formatDateStr(rd), month: m, year: y, name, card, amount: num, remark: rem });
    saveToStorage(); updateAutoCardSum(); renderLists(); closeModal(); showToast('已記低卡數');
};

// ================= 轉帳 Overview Checklist =================
window.toggleOverviewItemPaid = function(type, id) { takeSnapshot(); let it = curData()[type].find(i => i.id === id); if (it) it.isPaid = !it.isPaid; saveToStorage(); renderLists(); openTransferOverview(); };
window.toggleOverviewCardPaid = function(cName) {
    takeSnapshot(); if (!appData.cardPaid) appData.cardPaid = {};
    let k = `${displayYear}_${currentMonth}_${cName}`; appData.cardPaid[k] = !appData.cardPaid[k];
    saveToStorage(); renderLists(); openTransferOverview();
};
window.openTransferOverview = function() {
    let md = curData(); if (!md) return;
    const getVal = kws => {
        let t = 'fixed', it = md.fixed.find(i => kws.some(k => i.name.toLowerCase().includes(k.toLowerCase())));
        if (!it) { t = 'variable'; it = md.variable.find(i => kws.some(k => i.name.toLowerCase().includes(k.toLowerCase()))); }
        return it ? { name: escapeHTML(it.name.replace(/\s*\(\d+\/\d+\)$/, '')), amt: parseCalculatedValue(it.amount), type: t, id: it.id, isPaid: !!it.isPaid } : { name: kws[0], amt: 0, id: null };
    };
    let vs = md.variable.find(i => i.name.includes('🐷 草錢') && !i.name.includes('保險') && !i.name.includes('LD'));
    let vObj = vs ? { name: escapeHTML(vs.name), amt: parseCalculatedValue(vs.amount), type: 'variable', id: vs.id, isPaid: !!vs.isPaid } : { amt: 0 };
    let ins = getVal(['保險草錢']), mort = getVal(['18C 供樓', '730']), f1 = getVal(['Facial']), f2 = getVal(['Lash']), f3 = getVal(['LD 草錢', 'LD草錢']), f4 = getVal(['Grand loan']);
    const row = o => o.amt > 0 ? `<label style="display:flex; justify-content:space-between; padding:6px 0; border-bottom:1px dashed var(--border); font-size:13px; ${o.isPaid ? 'opacity:0.4; text-decoration:line-through;' : ''}"><span><input type="checkbox" ${o.isPaid ? 'checked' : ''} onchange="toggleOverviewItemPaid('${o.type}','${o.id}')">${o.name}</span><span class="serif-num">$${formatNumberWithComma(o.amt)}</span></label>` : '';
    const grp = (t, h, tot, col) => tot > 0 ? `<div class="wealth-dash-card"><div style="font-weight:700; color:${col}; border-bottom:1px solid var(--border); padding-bottom:4px; margin-bottom:4px;">${t}</div>${h}<div style="display:flex; justify-content:space-between; font-weight:700; padding-top:6px;"><span>Total</span><span class="serif-num" style="color:${col};">$${formatNumberWithComma(tot)}</span></div></div>` : '';
    showModal(`<div class="modal-title">轉帳 Checklist · ${monthNames[currentMonth - 1]} ${displayYear}</div><div style="flex:1; overflow-y:auto;">${grp('HSBC One 儲蓄', row(vObj) + row(ins), vObj.amt + ins.amt, 'var(--sage)')}${grp('730 供樓', row(mort), mort.amt, 'var(--terracotta)')}${grp('留喺主戶口', row(f1) + row(f2) + row(f3) + row(f4), f1.amt + f2.amt + f3.amt + f4.amt, 'var(--text-main)')}</div><button class="modal-btn btn-earth-close" onclick="closeModal()">關閉</button>`);
};
// ================= 卡數報表、Balance & 管理 =================
window.toggleLedgerCard = function(c) { collapsedLedgerCards[c] = !collapsedLedgerCards[c]; openLedgerStatement(); };
window.toggleSingleCardPaid = function(cName) {
    takeSnapshot(); if (!appData.cardPaid) appData.cardPaid = {};
    let k = `${displayYear}_${currentMonth}_${cName}`; appData.cardPaid[k] = !appData.cardPaid[k];
    let entries = appData.ledger.filter(l => l.month === currentMonth && l.year === displayYear), active = new Set(entries.map(l => l.card));
    Object.keys(appData.cardBalances || {}).forEach(bk => { let p = bk.split('_'); if (p.length === 3 && parseInt(p[0]) === displayYear && parseInt(p[1]) === currentMonth) active.add(p[2]); });
    let allPaid = active.size > 0 && Array.from(active).every(c => appData.cardPaid[`${displayYear}_${currentMonth}_${c}`]);
    let ci = curData().variable.find(i => i.name === '💳 卡數'); if (ci) ci.isPaid = allPaid;
    saveToStorage(); openLedgerStatement(); renderLists();
};
window.setCardBalance = function(month, cName) {
    let k = `${displayYear}_${month}_${cName}`, cur = appData.cardBalances[k] !== undefined ? appData.cardBalances[k] : "";
    customPrompt(`「${cName}」結單總額`, cur, val => {
        if (val === null) return;
        let p = getValidNumber(val); if (p === null) return customAlert("請輸入有效數字");
        takeSnapshot(); if (p === 0 && val.trim() === "") delete appData.cardBalances[k]; else appData.cardBalances[k] = p;
        saveToStorage(); updateAutoCardSum(); openLedgerStatement(); renderLists(); showToast('Balance 已更新');
    });
};
window.openLedgerActionSheet = function(id) {
    showAlertModal(`<div style="display:flex; flex-direction:column; gap:8px;"><button class="modal-btn btn-earth-primary" style="margin:0;" onclick="closeAlertModal(); openAddLedgerModal(true, '${id}');">編輯項目</button><button class="modal-btn btn-earth-danger" style="margin:0;" onclick="closeAlertModal(); deleteLedgerEntry('${id}');">刪除項目</button><button class="modal-btn btn-earth-close" style="margin:0;" onclick="closeAlertModal()">取消</button></div>`);
};
window.deleteLedgerEntry = function(id) {
    customConfirm('確定刪除此卡數紀錄？', () => { takeSnapshot(); appData.ledger = appData.ledger.filter(l => l.id !== id); saveToStorage(); updateAutoCardSum(); openLedgerStatement(); renderLists(); showToast('已刪除'); });
};
window.openLedgerStatement = function() {
    let mEntries = (appData.ledger || []).filter(l => l.month === currentMonth && l.year === displayYear), cg = {}, overall = 0, unalloc = [];
    mEntries.forEach(l => { if (!cg[l.card]) cg[l.card] = []; cg[l.card].push(l); });
    Object.keys(appData.cardBalances || {}).forEach(k => { let p = k.split('_'); if (p.length === 3 && parseInt(p[0]) === displayYear && parseInt(p[1]) === currentMonth && !cg[p[2]]) cg[p[2]] = []; });
    Object.keys(cg).forEach(c => {
        let ms = cg[c].reduce((s, l) => s + l.amount, 0), bal = appData.cardBalances[`${displayYear}_${currentMonth}_${c}`];
        if (bal !== undefined) { overall += bal; if (Math.abs(bal - ms) > 0.01) unalloc.push({ card: c, amt: bal - ms }); } else overall += ms;
    });
    const row = (l, showTag) => {
        let al = appData.cardAliases[l.card] ? appData.cardAliases[l.card].toUpperCase() : l.card.substring(0, 4).toUpperCase();
        return `<div style="display:grid; grid-template-columns:${showTag ? '44px 1fr 64px 22px 80px' : '44px 1fr 22px 80px'}; align-items:center; padding:6px 4px; font-size:12px; gap:4px; border-bottom:1px dashed var(--border);"><span style="color:var(--text-muted);">${l.date}</span><span style="font-weight:600; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">${escapeHTML(l.name)}</span>${showTag ? `<span class="card-tag">${escapeHTML(al)}</span>` : ''}<button class="emoji-btn" onclick="openLedgerActionSheet('${l.id}')">⋯</button><span class="serif-num" style="text-align:right; color:var(--brick); font-weight:700;">$${formatNumberWithComma(l.amount)}</span></div>`;
    };
    let html = '';
    if (ledgerViewMode === 'date') {
        html = (mEntries.length === 0 && unalloc.length === 0) ? '<div class="empty-state">無卡數紀錄</div>'
            : `<div class="wealth-dash-card">${mEntries.map(l => row(l, true)).join('')}${unalloc.map(u => `<div style="display:flex; justify-content:space-between; padding:6px 4px; font-size:11px; color:var(--text-muted);"><span>Unallocated (${escapeHTML(u.card)})</span><span class="serif-num">$${formatNumberWithComma(u.amt)}</span></div>`).join('')}</div>`;
    } else {
        html = Object.keys(cg).length === 0 ? '<div class="empty-state">無卡數紀錄</div>' : Object.keys(cg).map(c => {
            let ms = cg[c].reduce((s, l) => s + l.amount, 0), bal = appData.cardBalances[`${displayYear}_${currentMonth}_${c}`], tot = bal !== undefined ? bal : ms;
            let isPaid = !!(appData.cardPaid && appData.cardPaid[`${displayYear}_${currentMonth}_${c}`]), isCol = collapsedLedgerCards[c];
            let al = appData.cardAliases[c] ? appData.cardAliases[c].toUpperCase() : c.substring(0, 4).toUpperCase();
            return `<div class="wealth-dash-card" style="padding:10px;"><div style="display:flex; justify-content:space-between; align-items:center; cursor:pointer; ${isPaid ? 'opacity:0.45; text-decoration:line-through;' : ''}" onclick="toggleLedgerCard('${escapeHTML(c)}')"><span><input type="checkbox" ${isPaid ? 'checked' : ''} onclick="event.stopPropagation(); toggleSingleCardPaid('${escapeHTML(c)}')"> <b>${escapeHTML(al)}</b> <button class="emoji-btn" style="font-size:12px;" onclick="event.stopPropagation(); setCardBalance(${currentMonth}, '${escapeHTML(c)}')">📝</button></span><span class="serif-num" style="font-weight:700;">$${formatNumberWithComma(tot)}</span></div><div style="display:${isCol ? 'none' : 'block'}; margin-top:6px;">${cg[c].map(l => row(l, false)).join('')}</div></div>`;
        }).join('');
    }
    showModal(`<div class="modal-title">卡數明細 · ${monthNames[currentMonth - 1]} ${displayYear}</div><div class="serif-num" style="text-align:center; font-size:26px; font-weight:700; color:var(--brick); margin-bottom:12px;">$${formatNumberWithComma(overall)}</div><div class="savings-filter-group"><button class="filter-btn ${ledgerViewMode === 'date' ? 'active' : ''}" onclick="ledgerViewMode='date'; openLedgerStatement()">By Time</button><button class="filter-btn ${ledgerViewMode === 'card' ? 'active' : ''}" onclick="ledgerViewMode='card'; openLedgerStatement()">By Card</button></div><div class="inst-tab-content-wrapper">${html}</div><div class="modal-2x2-grid"><button class="modal-2x2-btn btn-earth-close" onclick="openGlobalSetBalanceModal(true)">入 Balance</button><button class="modal-2x2-btn btn-earth-primary" onclick="openAddLedgerModal(true)">+ Record</button></div>`);
};

window.openGlobalSetBalanceModal = function(fromStmt = false) {
    let cards = appData.cards || [];
    let opts = cards.map(c => `<option value="${escapeHTML(c)}">${escapeHTML(c)}</option>`).join('');
    showModal(`<div class="modal-title">入卡數 Balance · ${monthNames[currentMonth - 1]} ${displayYear}</div>
        <select id="gsbCard" style="width:100%; margin-bottom:12px;" onchange="let k=displayYear+'_'+currentMonth+'_'+this.value; document.getElementById('gsbAmt').value=appData.cardBalances[k]!==undefined?formatNumberWithComma(appData.cardBalances[k]):'';">${opts}</select>
        <input type="text" inputmode="none" id="gsbAmt" class="modal-input tabular" placeholder="輸入結單總額 (留空則清除)..." style="margin-bottom:16px;">
        <div class="modal-2x2-grid"><button class="modal-2x2-btn btn-earth-close" onclick="${fromStmt ? 'openLedgerStatement()' : 'closeModal()'}">返回</button><button class="modal-2x2-btn btn-earth-primary" onclick="execGlobalSetBalance()">儲存</button></div>`);
};
window.execGlobalSetBalance = function() {
    let c = document.getElementById('gsbCard').value, val = document.getElementById('gsbAmt').value, p = getValidNumber(val);
    if (p === null && val.trim() !== "") return customAlert("請輸入有效數字");
    takeSnapshot(); let k = `${displayYear}_${currentMonth}_${c}`;
    if (val.trim() === "") delete appData.cardBalances[k]; else appData.cardBalances[k] = p;
    saveToStorage(); updateAutoCardSum(); renderLists(); showToast('Balance 已更新');
};

// ================= 轉落卡數 (單一 Dropdown + ◀ ▶) =================
window.transMonthLocked = false;
window.setTransferYM = function(y, m) { let s = document.getElementById('transYM'); if (!s) return; let v = `${y}_${m}`; if (!Array.from(s.options).some(o => o.value === v)) s.add(new Option(`${monthNames[m - 1]} ${y}`, v)); s.value = v; };
window.shiftTransferYM = function(d) {
    let s = document.getElementById('transYM'); if (!s || !s.value) return;
    let [y, m] = s.value.split('_').map(Number), abs = y * 12 + m + d;
    if (window.transMinAbs && abs < window.transMinAbs) return;
    window.transMonthLocked = true; setTransferYM(Math.floor((abs - 1) / 12), (abs - 1) % 12 + 1);
};
window.openTransferToCardModal = function(type, index) {
    syncTempData = { type, index }; window.transMonthLocked = false;
    let item = curData()[type][index], today = new Date(), iso = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
    let defCard = appData.defaultCard || (appData.cards && appData.cards[0]) || '';
    let actY = appData.settings.activeYear || realCurrentYear, actM = appData.settings.activeMonth || realCurrentMonth;
    let minAbs = actY * 12 + actM, maxAbs = Math.max(realCurrentYear + 1, actY + 1) * 12 + 12; window.transMinAbs = minAbs;
    let ymOpts = ''; for (let abs = minAbs; abs <= maxAbs; abs++) { let y = Math.floor((abs - 1) / 12), m = (abs - 1) % 12 + 1; ymOpts += `<option value="${y}_${m}">${monthNames[m - 1]} ${y}</option>`; }
    let cOpts = (appData.cards || []).map(c => `<option value="${escapeHTML(c)}" ${c === defCard ? 'selected' : ''}>${escapeHTML(c)}</option>`).join('');
    showModal(`<div class="modal-title">轉落卡數</div><p style="text-align:center; font-size:12px; color:var(--text-muted); margin-bottom:14px;">${escapeHTML(item.name)} ($${formatNumberWithComma(parseCalculatedValue(item.amount))})</p>
        <select id="transCard" style="width:100%; margin-bottom:10px;">${cOpts}</select>
        <input type="date" id="transDate" class="modal-input" value="${iso}" style="margin-bottom:10px;">
        <div style="display:flex; align-items:center; gap:6px; margin-bottom:16px;"><button type="button" class="modal-btn" style="margin:0; width:38px; height:36px; padding:0;" onclick="shiftTransferYM(-1)">◀</button><select id="transYM" style="flex:1; text-align:center;" onchange="window.transMonthLocked=true;">${ymOpts}</select><button type="button" class="modal-btn" style="margin:0; width:38px; height:36px; padding:0;" onclick="shiftTransferYM(1)">▶</button></div>
        <div class="modal-2x2-grid"><button class="modal-2x2-btn btn-earth-close" onclick="closeModal()">取消</button><button class="modal-2x2-btn btn-earth-primary" onclick="execTransferToCard()">確定轉移</button></div>`);
};
window.execTransferToCard = function() {
    let { type, index } = syncTempData, item = curData()[type][index], card = document.getElementById('transCard').value, rd = document.getElementById('transDate').value, [y, m] = document.getElementById('transYM').value.split('_').map(Number);
    let amt = parseCalculatedValue(item.amount); if (amt <= 0) return customAlert('此項目無金額');
    takeSnapshot(); initYear(y); let lid = generateId();
    appData.ledger.push({ id: lid, isoDate: rd, date: formatDateStr(rd), month: m, year: y, name: item.name, card, amount: amt, remark: "" });
    item.originalName = item.name; item.originalAmount = amt; item.linkedLedgerId = lid; item.name += " (已轉卡數)"; item.amount = ""; item.isTransferred = true;
    saveToStorage(); updateAutoCardSum(); renderLists(); closeModal(); showToast('已轉落卡數');
};
window.revertTransferFromCard = function(type, index) {
    takeSnapshot(); let item = curData()[type][index];
    if (item.linkedLedgerId) appData.ledger = appData.ledger.filter(l => l.id !== item.linkedLedgerId);
    item.name = item.originalName || item.name.replace(" (已轉卡數)", ""); item.amount = formatNumberWithComma(item.originalAmount || 0); item.isTransferred = false;
    delete item.originalName; delete item.originalAmount; delete item.linkedLedgerId;
    saveToStorage(); updateAutoCardSum(); renderLists(); showToast('已撤銷轉卡');
};

// ================= 同步 / 分期 / 刪除 =================
window.openNormalDeleteModal = function(type, index) {
    let item = curData()[type][index]; if (!item) return;
    customConfirm(`確定刪除「<b>${escapeHTML(item.name)}</b>」？`, () => { takeSnapshot(); curData()[type].splice(index, 1); saveToStorage(); renderLists(); showToast('已刪除'); });
};
window.openItemSyncModal = function(type, index) {
    syncTempData = { type, index }; let item = curData()[type][index];
    showModal(`<div class="modal-title">同步 / 建立分期</div><p style="text-align:center; font-size:13px; color:var(--text-sub); margin-bottom:16px;">${escapeHTML(item.name)}</p>
        <button class="modal-btn btn-earth-primary" onclick="execSyncFutureAll()">同步此項目至下年年底</button>
        <div style="border-top:1px dashed var(--border); margin:16px 0; padding-top:14px;">
            <div style="font-size:12px; font-weight:600; color:var(--text-muted); margin-bottom:8px;">建立分期 (每期相同金額)</div>
            <input type="number" id="installmentCount" class="modal-input" value="12" placeholder="期數 (2-24)" style="margin-bottom:10px;">
            <button class="modal-btn" onclick="execInstallmentSync()">執行分期</button>
        </div>
        <button class="modal-btn btn-earth-close" onclick="closeModal()">返回</button>`);
};
window.execSyncFutureAll = function() {
    takeSnapshot(); let { type, index } = syncTempData, item = curData()[type][index];
    for (let y = displayYear; y <= realCurrentYear + 1; y++) {
        for (let m = (y === displayYear ? currentMonth + 1 : 1); m <= 12; m++) {
            initYear(y); let list = appData.years[y][m][type], exist = list.find(i => i.name === item.name);
            if (exist) exist.amount = item.amount; else list.push({ ...JSON.parse(JSON.stringify(item)), id: generateId() });
        }
    }
    saveToStorage(); renderLists(); closeModal(); showToast('已同步至下年底');
};
window.execInstallmentSync = function() {
    let count = parseInt(document.getElementById('installmentCount').value); if (isNaN(count) || count < 2 || count > 24) return customAlert('請輸入 2 至 24 期');
    let { type, index } = syncTempData, item = curData()[type][index], base = item.name.replace(/\s*\(\d+\/\d+\)$/, '');
    takeSnapshot(); item.name = `${base} (1/${count})`;
    for (let i = 1; i < count; i++) {
        let abs = displayYear * 12 + currentMonth + i, ty = Math.floor((abs - 1) / 12), tm = (abs - 1) % 12 + 1;
        initYear(ty); appData.years[ty][tm][type].push({ id: generateId(), name: `${base} (${i + 1}/${count})`, amount: item.amount });
    }
    saveToStorage(); renderLists(); closeModal(); showToast('已建立分期');
};

// ================= 統計圖表 & 設定 / Export / Import =================
window.openStatisticsModal = function() {
    if (!appData.categories || !appData.categories.length) appData.categories = JSON.parse(JSON.stringify(defaultCategories));
    let total = 0, cats = {}; appData.categories.forEach(c => cats[c.emoji] = { name: c.name, amt: 0 });
    let other = 0;
    const add = (n, a) => { if (a <= 0) return; total += a; let f = appData.categories.find(c => n.startsWith(c.emoji)); if (f) cats[f.emoji].amt += a; else other += a; };
    curData().variable.filter(i => i.name !== '💳 卡數' && i.name !== '🐷 草錢').forEach(i => add(i.name, parseCalculatedValue(i.amount)));
    (appData.ledger || []).filter(l => l.month === currentMonth && l.year === displayYear).forEach(l => add(l.name, l.amount));
    let data = Object.keys(cats).filter(e => cats[e].amt > 0).map((e, i) => ({ name: `${e} ${cats[e].name}`, amt: cats[e].amt, color: chartColors[i % chartColors.length] }));
    if (other > 0) data.push({ name: '其他', amt: other, color: '#D6CDC4' });
    data.sort((a, b) => b.amt - a.amt);
    let deg = 0, grad = total > 0 ? data.map(d => { let s = deg; deg += (d.amt / total) * 360; return `${d.color} ${s}deg ${deg}deg`; }).join(',') : '#E6DDD0 0deg 360deg';
    let rows = data.map(d => `<div class="cat-stat-row"><span class="cat-color-dot" style="background:${d.color};"></span><span>${d.name} (${Math.round(d.amt / total * 100)}%)</span><span class="serif-num" style="text-align:right;">$${formatNumberWithComma(d.amt)}</span></div>`).join('');
    showModal(`<div class="modal-title">洗費分佈 · ${monthNames[currentMonth - 1]} ${displayYear}</div><div class="donut-chart-container"><div class="donut-chart" style="background:conic-gradient(${grad});"></div><div class="donut-hole"><span style="font-size:10px; color:var(--text-muted);">TOTAL</span><span class="serif-num" style="font-size:17px; font-weight:700;">$${formatNumberWithComma(total)}</span></div></div><div class="wealth-dash-card">${rows || '<div class="empty-state">今個月未有洗費</div>'}</div><button class="modal-btn btn-earth-close" onclick="closeModal()">關閉</button>`);
};

window.openResetMenu = function() {
    showModal(`<div class="modal-title">設定與備份</div>
        <div class="wealth-dash-card"><div style="font-weight:700; margin-bottom:8px;">Export & Import 備份</div><div style="display:flex; gap:8px;"><button class="modal-btn" style="margin:0; flex:1;" onclick="openExportModal()">📤 Export</button><button class="modal-btn btn-earth-primary" style="margin:0; flex:1;" onclick="importData()">📥 Import</button></div></div>
        <div class="wealth-dash-card" style="background:var(--brick-bg); border-color:#E5C2C2;"><div style="font-weight:700; color:var(--brick); margin-bottom:8px;">重置當月預算</div><button class="modal-btn btn-earth-danger" style="margin:0;" onclick="confirmSingleMonthReset()">還原當月至預設</button></div>
        <button class="modal-btn btn-earth-close" onclick="closeModal()">關閉</button>`);
};
window.confirmSingleMonthReset = function() {
    customConfirm(`確定重置 ${monthNames[currentMonth - 1]} ${displayYear}？`, () => {
        takeSnapshot(); delete appData.years[displayYear][currentMonth]; initYear(displayYear);
        appData.ledger = appData.ledger.filter(l => !(l.month === currentMonth && l.year === displayYear));
        saveToStorage(); renderAllViews(); closeModal(); showToast('已重置當月');
    });
};
window.openExportModal = function() {
    showModal(`<div class="modal-title">匯出資料 (JSON)</div><div class="wealth-dash-card" style="gap:10px;">
        <label><input type="checkbox" id="exp_budget" checked> 日常記帳及卡數</label>
        <label><input type="checkbox" id="exp_savings" checked> 草錢、專項金庫、目標及願望</label>
        <label><input type="checkbox" id="exp_property" checked> 18C 物業開支</label>
        <label><input type="checkbox" id="exp_inventory" checked> 存貨管家</label>
        <label><input type="checkbox" id="exp_packing" checked> Packing List 及範本</label>
        <label><input type="checkbox" id="exp_settings" checked> 系統設定</label></div>
        <div class="modal-2x2-grid"><button class="modal-2x2-btn btn-earth-close" onclick="openResetMenu()">返回</button><button class="modal-2x2-btn btn-earth-primary" onclick="execCustomExport()">匯出</button></div>`);
};
window.execCustomExport = function() {
    let out = { isModular: true, version: "2.1", timestamp: new Date().toISOString() };
    if (document.getElementById('exp_budget').checked) out.budget = { years: appData.years, ledger: appData.ledger, cardBalances: appData.cardBalances, cardPaid: appData.cardPaid, deficitChecked: appData.deficitChecked, activeSettings: appData.settings, customTemplate: appData.customTemplate };
    if (document.getElementById('exp_savings').checked) out.savings = { wealthData, wishlist: appData.wishlist, projects: appData.projects, vaults: appData.vaults || [] };
    if (document.getElementById('exp_property').checked) out.property = appData.property || { years: {} };
    if (document.getElementById('exp_packing').checked) out.packing = { packingMaster: appData.packingMaster || [], packingState: appData.packingState || null, packingTemplates: appData.packingTemplates || [] };
    if (document.getElementById('exp_settings').checked) out.settings = { progressSettings, categories: appData.categories, cards: appData.cards, cardAliases: appData.cardAliases, cardSettings: appData.cardSettings, defaultCard: appData.defaultCard };
    if (document.getElementById('exp_inventory').checked) out.inventory = { data: JSON.parse(localStorage.getItem('inventoryData') || '[]'), loc: JSON.parse(localStorage.getItem('locations') || '[]'), cat: JSON.parse(localStorage.getItem('categories') || '[]'), adhoc: JSON.parse(localStorage.getItem('adHocList') || '[]') };
    let dl = document.createElement('a'); dl.href = "data:text/json;charset=utf-8," + encodeURIComponent(JSON.stringify(out)); dl.download = `Budget_Backup_${displayYear}_${currentMonth}.json`;
    document.body.appendChild(dl); dl.click(); dl.remove(); closeModal(); showToast('已匯出備份');
};
window.importData = function() {
    let inp = document.createElement('input'); inp.type = 'file'; inp.accept = '.json';
    inp.onchange = e => {
        let r = new FileReader();
        r.onload = async ev => {
            try {
                let imp = JSON.parse(ev.target.result); takeSnapshot();
                if (!imp.isModular && imp.appData) { appData = imp.appData; wealthData = imp.wealthData || wealthData; }
                else {
                    if (imp.budget) Object.assign(appData, { years: imp.budget.years || appData.years, ledger: imp.budget.ledger || appData.ledger, cardBalances: imp.budget.cardBalances || appData.cardBalances, cardPaid: imp.budget.cardPaid || appData.cardPaid, settings: imp.budget.activeSettings || appData.settings });
                    if (imp.savings) { wealthData = imp.savings.wealthData || wealthData; appData.wishlist = imp.savings.wishlist || appData.wishlist; appData.projects = imp.savings.projects || appData.projects; if (imp.savings.vaults) appData.vaults = imp.savings.vaults; }
                    if (imp.property) appData.property = imp.property;
                    if (imp.packing) Object.assign(appData, imp.packing);
                    if (imp.settings) Object.assign(appData, { categories: imp.settings.categories || appData.categories, cards: imp.settings.cards || appData.cards, cardAliases: imp.settings.cardAliases || appData.cardAliases, cardSettings: imp.settings.cardSettings || appData.cardSettings });
                    if (imp.inventory) { localStorage.setItem('inventoryData', JSON.stringify(imp.inventory.data || [])); localStorage.setItem('locations', JSON.stringify(imp.inventory.loc || [])); localStorage.setItem('categories', JSON.stringify(imp.inventory.cat || [])); localStorage.setItem('adHocList', JSON.stringify(imp.inventory.adhoc || [])); }
                }
                saveToStorage(); await syncToGoogleSheet(); showToast('已載入備份'); setTimeout(() => location.reload(), 400);
            } catch (err) { customAlert('檔案格式不正確'); }
        };
        r.readAsText(e.target.files[0]);
    };
    inp.click();
};

// ================= 草錢、金庫、目標 & 願望 =================
function getRealMonthFinancials(y, m) {
    if (!appData.years[y] || !appData.years[y][m]) return { remaining: 0, targetSaving: 0 };
    let d = appData.years[y][m], inc = d.income.reduce((s, i) => s + parseCalculatedValue(i.amount), 0), fix = d.fixed.reduce((s, i) => s + parseCalculatedValue(i.amount), 0), va = d.variable.reduce((s, i) => s + parseCalculatedValue(i.amount), 0), ts = d.variable.find(i => i.name === "🐷 草錢");
    return { remaining: inc - fix - va, targetSaving: ts ? parseCalculatedValue(ts.amount) : 0 };
}
function calculateRealTotalSaved(endY, endM, filter) {
    let total = 0;
    for (let y = realCurrentYear; y <= endY; y++) {
        for (let m = (y === realCurrentYear ? realCurrentMonth : 1); m <= (y === endY ? endM : 12); m++) {
            let mw = wealthData.years[y] && wealthData.years[y].months[m]; if (!mw || !appData.years[y] || !appData.years[y][m]) continue;
            let bn = appData.years[y][m].variable.find(i => i.name === "🐷 草錢"), bl = appData.years[y][m].fixed.find(i => i.name === "🐷 LD 草錢");
            let n = mw.normalSaving !== "" ? parseCalculatedValue(mw.normalSaving) : (bn ? parseCalculatedValue(bn.amount) : 0);
            let l = mw.ldSaving !== "" ? parseCalculatedValue(mw.ldSaving) : (bl ? parseCalculatedValue(bl.amount) : 0);
            if ((filter === 'all' || filter === 'normal') && mw.isNormalCounted) total += n;
            if ((filter === 'all' || filter === 'ld') && mw.isLdCounted) total += l;
            (mw.adjustments || []).forEach(a => { let t = a.type || 'normal'; if ((filter === 'all' || filter === t) && ((t === 'normal' && mw.isNormalCounted) || (t === 'ld' && mw.isLdCounted))) total += parseCalculatedValue(a.amount); });
        }
    }
    return total;
}
window.switchSavingsTab = function(t) {
    savingsTabMode = t;
    document.getElementById('sav-tab-btn-timeline').classList.toggle('active', t === 'timeline');
    document.getElementById('sav-tab-btn-projects').classList.toggle('active', t === 'projects');
    document.getElementById('savingsTimelineContainer').style.display = t === 'timeline' ? 'block' : 'none';
    document.getElementById('savingsProjectsContainer').style.display = t === 'projects' ? 'block' : 'none';
};
window.setSavingsFilter = function(f) { savingsFilter = f; document.querySelectorAll('#savingsTimelineContainer .filter-btn').forEach(b => b.classList.remove('active')); document.getElementById('filter-' + f).classList.add('active'); renderSavingsView(); };
window.setWishlistFilter = function(f) { wishlistFilter = f; document.querySelectorAll('#wishlistView .filter-btn').forEach(b => b.classList.remove('active')); let b = document.getElementById('wl-filter-' + f); if (b) b.classList.add('active'); renderWishlistView(); };
window.updateBaseWealth = function(v) { takeSnapshot(); wealthData.baseWealth = parseCalculatedValue(v); saveToStorage(); renderAllViews(); };
window.updateLdBalance = function(v) { takeSnapshot(); let nt = parseCalculatedValue(v); wealthData.baseLdWealth = nt - calculateRealTotalSaved(wealthData.asAtYear, wealthData.asAtMonth, 'ld'); saveToStorage(); renderAllViews(); showToast('LD 結餘已更新'); };
window.toggleSavingsMonthCollapse = function(k) { collapsedSavingsMonths[k] = !collapsedSavingsMonths[k]; renderSavingsView(); };
window.toggleAllSavingsMonths = function() { isAllSavingsMonthsExpanded = !isAllSavingsMonthsExpanded; Object.keys(collapsedSavingsMonths).forEach(k => collapsedSavingsMonths[k] = !isAllSavingsMonthsExpanded); renderSavingsView(); };
window.toggleMonthCounted = function(y, m, st) { takeSnapshot(); initYear(y); let mw = wealthData.years[y].months[m]; mw.isCounted = st; mw.isNormalCounted = st; mw.isLdCounted = st; saveToStorage(); renderAllViews(); };
window.toggleSavingCounted = function(y, m, t, st) { takeSnapshot(); initYear(y); let mw = wealthData.years[y].months[m]; if (t === 'normal') mw.isNormalCounted = st; else mw.isLdCounted = st; mw.isCounted = mw.isNormalCounted || mw.isLdCounted; saveToStorage(); renderAllViews(); };
window.addAdjustment = function(y, m, t) { takeSnapshot(); initYear(y); wealthData.years[y].months[m].adjustments.push({ name: t === 'ld' ? 'LD 調整' : '調整', amount: '', type: t }); saveToStorage(); renderAllViews(); };
window.updateAdjustment = function(y, m, i, f, v) { takeSnapshot(); wealthData.years[y].months[m].adjustments[i][f] = v; saveToStorage(); renderAllViews(); };
window.deleteAdjustment = function(y, m, i) { takeSnapshot(); wealthData.years[y].months[m].adjustments.splice(i, 1); saveToStorage(); renderAllViews(); };

window.openTransferLdModal = function() {
    let maxLd = (wealthData.baseLdWealth || 0) + calculateRealTotalSaved(wealthData.asAtYear, wealthData.asAtMonth, 'ld');
    customPrompt(`提取 LD 金庫至主戶口 (現有 $${formatNumberWithComma(maxLd)})`, '', val => {
        let amt = getValidNumber(val); if (!amt || amt <= 0) return;
        takeSnapshot(); initYear(displayYear);
        wealthData.years[displayYear].months[currentMonth].adjustments.push({ name: '提取至主戶口', amount: `-${amt}`, type: 'ld' });
        wealthData.baseWealth = parseCalculatedValue(wealthData.baseWealth) + amt;
        saveToStorage(); renderAllViews(); showToast(`已提取 $${formatNumberWithComma(amt)}`);
    });
};

window.getVaultAutoData = function(v) {
    let total = 0, records = [], endAbs = displayYear * 12 + currentMonth + 1;
    for (let y in appData.years) for (let m = 1; m <= 12; m++) {
        let abs = parseInt(y) * 12 + m; if (abs > endAbs || !appData.years[y][m]) continue;
        ['income', 'variable', 'fixed'].forEach(t => (appData.years[y][m][t] || []).forEach(it => {
            let amt = parseCalculatedValue(it.amount); if (amt === 0) return;
            let byName = v.linkedItemName && it.name.includes(v.linkedItemName), byId = it.vaultId === v.id;
            if (byName || byId) {
                let fa = (byId && it.vaultAction === 'deduct') ? -Math.abs(amt) : Math.abs(amt);
                let ig = v.ignoredMonths && v.ignoredMonths.includes(`${y}_${m}_${it.id}`);
                if (!ig) total += fa;
                records.push({ date: `${monthNames[m - 1]} ${y}`, note: it.name, amt: ig ? 0 : fa, isIgnored: ig, ignoreKey: `${y}_${m}_${it.id}`, isAuto: true });
            }
        }));
    }
    return { total, records };
};
window.renderVaultsDashboard = function() {
    let c = document.getElementById('vaultsDashboardContainer'); if (!c) return;
    let active = (appData.vaults || []).filter(v => v.status !== 'closed');
    if (!active.length) { c.innerHTML = `<div class="empty-state" style="min-height:60px; padding:14px; cursor:pointer;" onclick="openCreateVaultModal()">+ 新增專項金庫</div>`; return; }
    let cards = active.map(v => {
        let man = (v.history || []).filter(h => !h.isIgnored).reduce((s, h) => s + h.amt, 0), bal = man + getVaultAutoData(v).total;
        return `<div class="wealth-dash-card" style="min-width:135px; flex:1; margin:0; cursor:pointer;" onclick="openVaultDetails('${v.id}')"><div style="font-size:12px; font-weight:700;">${escapeHTML(v.name)}</div><div class="serif-num" style="font-size:18px; font-weight:700; color:var(--brick);">$${formatNumberWithComma(bal)}</div></div>`;
    }).join('');
    c.innerHTML = `<div style="display:flex; justify-content:space-between; margin-bottom:6px;"><span style="font-size:12px; font-weight:700; color:var(--text-muted);">專項金庫</span><button class="btn-text" onclick="openCreateVaultModal()">+ 新增</button></div><div style="display:flex; gap:8px; overflow-x:auto;">${cards}</div>`;
};
window.openCreateVaultModal = function(isEdit = false, vid = null) {
    let v = isEdit ? appData.vaults.find(x => x.id === vid) : null;
    showModal(`<div class="modal-title">${isEdit ? '編輯金庫' : '新增金庫'}</div><input type="text" id="vaultFormName" class="modal-input" placeholder="金庫名稱..." value="${v ? escapeHTML(v.name) : ''}" style="margin-bottom:10px;"><input type="number" id="vaultFormTarget" class="modal-input" placeholder="目標金額 (Optional)" value="${v ? v.target : ''}" style="margin-bottom:10px;"><input type="text" id="vaultFormLink" class="modal-input" placeholder="自動連動關鍵字 (如: 保險)" value="${v ? escapeHTML(v.linkedItemName || '') : ''}" style="margin-bottom:16px;"><div class="modal-2x2-grid"><button class="modal-2x2-btn btn-earth-close" onclick="closeModal()">取消</button><button class="modal-2x2-btn btn-earth-primary" onclick="saveVaultForm('${vid}')">儲存</button></div>`);
};
window.saveVaultForm = function(vid) {
    let name = document.getElementById('vaultFormName').value.trim(); if (!name) return customAlert('請輸入名稱');
    takeSnapshot();
    if (vid && vid !== 'null') { let v = appData.vaults.find(x => x.id === vid); v.name = name; v.target = parseFloat(document.getElementById('vaultFormTarget').value) || 0; v.linkedItemName = document.getElementById('vaultFormLink').value.trim(); }
    else appData.vaults.push({ id: 'v_' + Date.now(), name, target: parseFloat(document.getElementById('vaultFormTarget').value) || 0, linkedItemName: document.getElementById('vaultFormLink').value.trim(), ignoredMonths: [], status: 'active', history: [] });
    saveToStorage(); closeModal(); renderAllViews(); showToast('金庫已儲存');
};
window.openVaultDetails = function(vid) {
    let v = appData.vaults.find(x => x.id === vid); if (!v) return;
    let man = (v.history || []).filter(h => !h.isIgnored).reduce((s, h) => s + h.amt, 0), auto = getVaultAutoData(v), bal = man + auto.total;
    let hist = [...(v.history || []).map(h => ({ ...h, isAuto: false })), ...auto.records];
    let rows = hist.map(h => `<div style="display:flex; justify-content:space-between; padding:6px 0; border-bottom:1px dashed var(--border); font-size:12px;"><span>${escapeHTML(h.note)} <small style="color:var(--text-muted);">${h.date}</small></span><span class="serif-num" style="font-weight:700; color:${h.amt < 0 ? 'var(--brick)' : 'var(--sage)'};">${h.amt > 0 ? '+' : ''}$${formatNumberWithComma(Math.abs(h.amt))}</span></div>`).join('');
    showModal(`<div class="modal-title">${escapeHTML(v.name)}</div><div class="serif-num" style="text-align:center; font-size:28px; font-weight:700; color:var(--brick); margin-bottom:14px;">$${formatNumberWithComma(bal)}</div><div class="modal-2x2-grid" style="margin-top:0 !important; padding-top:0; margin-bottom:14px;"><button class="modal-2x2-btn" onclick="openVaultTransact('${vid}','add')">+ 存入</button><button class="modal-2x2-btn btn-earth-danger" onclick="openVaultTransact('${vid}','deduct')">- 提款</button></div><div class="wealth-dash-card" style="flex:1; overflow-y:auto;">${rows || '<div class="empty-state">無紀錄</div>'}</div><button class="modal-btn btn-earth-close" onclick="closeModal()">關閉</button>`);
};
window.openVaultTransact = function(vid, type) {
    customPrompt(type === 'deduct' ? '提款金額' : '存入金額', '', val => {
        let amt = getValidNumber(val); if (!amt || amt <= 0) return;
        takeSnapshot(); let v = appData.vaults.find(x => x.id === vid);
        v.history.push({ id: 'vh_' + Date.now(), date: formatDateStr(new Date().toISOString().slice(0, 10)), amt: type === 'deduct' ? -amt : amt, note: type === 'deduct' ? '獨立提款' : '獨立存入', isIgnored: false });
        saveToStorage(); openVaultDetails(vid); renderAllViews();
    });
};
window.openVaultPicker = function(type, index) {
    let active = (appData.vaults || []).filter(v => v.status !== 'closed'); if (!active.length) return customAlert('請先喺草錢頁建立金庫');
    let item = curData()[type][index], opts = active.map(v => `<option value="${v.id}" ${item.vaultId === v.id ? 'selected' : ''}>${escapeHTML(v.name)}</option>`).join('');
    showModal(`<div class="modal-title">連結金庫</div><select id="pickVaultId" style="width:100%; margin-bottom:10px;">${opts}</select><select id="pickVaultAction" style="width:100%; margin-bottom:16px;"><option value="deduct" ${item.vaultAction === 'deduct' ? 'selected' : ''}>由金庫代付 (免扣本月 Quota)</option><option value="add" ${item.vaultAction === 'add' ? 'selected' : ''}>額外存入金庫</option></select><div class="modal-2x2-grid"><button class="modal-2x2-btn btn-earth-danger" onclick="delete curData()['${type}'][${index}].vaultId; saveToStorage(); renderLists(); closeModal();">解除</button><button class="modal-2x2-btn btn-earth-primary" onclick="let it=curData()['${type}'][${index}]; it.vaultId=document.getElementById('pickVaultId').value; it.vaultAction=document.getElementById('pickVaultAction').value; saveToStorage(); renderLists(); closeModal();">確定</button></div>`);
};

function renderSavingsView() {
    renderVaultsDashboard(); renderProjects();
    let base = parseCalculatedValue(wealthData.baseWealth);
    document.getElementById('baseWealthInput').value = base ? formatNumberWithComma(base) : "";
    let norm = calculateRealTotalSaved(wealthData.asAtYear, wealthData.asAtMonth, 'normal'), ld = (wealthData.baseLdWealth || 0) + calculateRealTotalSaved(wealthData.asAtYear, wealthData.asAtMonth, 'ld');
    let finalW = base + norm, locked = (appData.vaults || []).filter(v => v.status !== 'closed').reduce((s, v) => s + Math.max(0, (v.history || []).filter(h => !h.isIgnored).reduce((a, b) => a + b.amt, 0) + getVaultAutoData(v).total), 0);
    document.getElementById('totalWealthValue').innerText = formatNumberWithComma(finalW);
    document.getElementById('freeWealthValue').innerText = formatNumberWithComma(finalW - locked);
    document.getElementById('totalLdInput').value = formatNumberWithComma(ld);
    document.getElementById('grandTotalWealthValue').innerText = formatNumberWithComma(finalW + ld);

    const listDiv = document.getElementById('savingsMonthsList'); listDiv.innerHTML = '';
    let minKeep = (appData.settings && appData.settings.activeYear) ? (appData.settings.activeYear * 12 + appData.settings.activeMonth) - 1 : 0;
    let startAbs = Math.max(realCurrentYear * 12 + realCurrentMonth, minKeep), endAbs = wealthData.asAtYear * 12 + wealthData.asAtMonth;
    if (endAbs < startAbs) { listDiv.innerHTML = '<div class="empty-state">過咗去嘅就由佢過去 🍃</div>'; return; }

    let html = '<div class="timeline-wrapper">';
    for (let abs = startAbs; abs <= endAbs; abs++) {
        let y = Math.floor((abs - 1) / 12), m = (abs - 1) % 12 + 1; initYear(y);
        let mw = wealthData.years[y].months[m], bn = appData.years[y][m].variable.find(i => i.name === "🐷 草錢"), bl = appData.years[y][m].fixed.find(i => i.name === "🐷 LD 草錢");
        let nv = bn ? parseCalculatedValue(bn.amount) : 0, lv = bl ? parseCalculatedValue(bl.amount) : 0, tot = 0;
        if ((savingsFilter === 'all' || savingsFilter === 'normal') && mw.isNormalCounted) tot += nv;
        if ((savingsFilter === 'all' || savingsFilter === 'ld') && mw.isLdCounted) tot += lv;
        (mw.adjustments || []).forEach(a => { if (savingsFilter === 'all' || savingsFilter === (a.type || 'normal')) tot += parseCalculatedValue(a.amount); });
        let k = `${y}_${m}`; if (collapsedSavingsMonths[k] === undefined) collapsedSavingsMonths[k] = !(y === wealthData.asAtYear && m === wealthData.asAtMonth);
        html += `<div class="timeline-node ${collapsedSavingsMonths[k] ? '' : 'expanded'}"><div class="timeline-dot ${abs === endAbs ? 'current' : ''}"></div><div class="timeline-content"><div class="timeline-header" onclick="toggleSavingsMonthCollapse('${k}')"><span><input type="checkbox" ${(mw.isNormalCounted || mw.isLdCounted) ? 'checked' : ''} onclick="event.stopPropagation()" onchange="toggleMonthCounted(${y},${m},this.checked)"> <b class="serif-num">${monthNames[m - 1]} ${y}</b></span><span class="serif-num" style="color:var(--sage); font-weight:700;">$${formatNumberWithComma(tot)}</span></div><div class="timeline-body"><div style="display:flex; justify-content:space-between; font-size:12px; margin-bottom:4px;"><label><input type="checkbox" ${mw.isNormalCounted ? 'checked' : ''} onchange="toggleSavingCounted(${y},${m},'normal',this.checked)"> 普通草錢</label><span class="serif-num">$${formatNumberWithComma(nv)}</span></div><div style="display:flex; justify-content:space-between; font-size:12px; margin-bottom:6px;"><label><input type="checkbox" ${mw.isLdCounted ? 'checked' : ''} onchange="toggleSavingCounted(${y},${m},'ld',this.checked)"> LD 草錢</label><span class="serif-num">$${formatNumberWithComma(lv)}</span></div><div style="display:flex; gap:6px;"><button class="btn-icon" style="background:var(--bg-sub);" onclick="addAdjustment(${y},${m},'normal')">+ 調整普通</button><button class="btn-icon" style="background:var(--bg-sub);" onclick="addAdjustment(${y},${m},'ld')">+ 調整 LD</button></div></div></div></div>`;
    }
    listDiv.innerHTML = html + '</div>';
}

function renderProjects() {
    let c = document.getElementById('projectsContainer'); if (!c) return;
    if (!appData.projects || !appData.projects.length) { c.innerHTML = '<div class="empty-state">尚未設定儲蓄目標</div>'; return; }
    c.innerHTML = appData.projects.map(p => {
        let saved = (p.history || []).reduce((s, h) => s + h.amount, 0), pct = p.targetAmount > 0 ? Math.min(100, saved / p.targetAmount * 100) : 0;
        return `<div class="project-item-line" style="background:linear-gradient(to right, var(--sage-bg) ${pct}%, var(--bg-card) ${pct}%); justify-content:space-between;" onclick="customPrompt('${escapeHTML(p.name)} 手動入錢','',v=>{let a=getValidNumber(v); if(a>0){takeSnapshot(); p.history.push({id:generateId(),date:new Date().toISOString(),amount:a}); saveToStorage(); renderSavingsView();}})"><span><b>${escapeHTML(p.name)}</b></span><span class="serif-num">$${formatNumberWithComma(saved)} / $${formatNumberWithComma(p.targetAmount)}</span></div>`;
    }).join('');
}
window.openAddProjectModal = function() {
    showModal(`<div class="modal-title">新增儲蓄目標</div><input type="text" id="newProjName" class="modal-input" placeholder="目標名稱..." style="margin-bottom:10px;"><input type="text" id="newProjAmt" inputmode="none" class="modal-input tabular" placeholder="目標金額..." style="margin-bottom:16px;"><div class="modal-2x2-grid"><button class="modal-2x2-btn btn-earth-close" onclick="closeModal()">取消</button><button class="modal-2x2-btn btn-earth-primary" onclick="let n=document.getElementById('newProjName').value.trim(), a=getValidNumber(document.getElementById('newProjAmt').value); if(!n||!a)return; takeSnapshot(); appData.projects.push({id:generateId(),name:n,targetAmount:a,isSynced:false,history:[]}); saveToStorage(); closeModal(); renderSavingsView();">建立</button></div>`);
};

function renderWishlistView() {
    let base = parseCalculatedValue(wealthData.baseWealth), projW = base + calculateRealTotalSaved(wlAsAtYear, wlAsAtMonth, wishlistFilter), cost = 0;
    document.getElementById('wlDashBaseAcc').innerText = formatMoney(base);
    document.getElementById('wlDashBaseWealth').innerText = formatMoney(projW);
    let c = document.getElementById('wishlistContainer');
    if (!appData.wishlist.length) { c.innerHTML = '<div class="empty-state">尚未有願望清單</div>'; document.getElementById('wlDashSimWealth').innerText = formatMoney(projW); return; }
    c.innerHTML = appData.wishlist.map(w => {
        let tot = w.mode === 'total' ? parseCalculatedValue(w.amountInput) : parseCalculatedValue(w.amountInput) * (w.installments || 1);
        if (w.isSimulated) cost += tot;
        return `<div class="wl-item-line ${w.isSimulated ? 'ticked' : ''}" style="justify-content:space-between;" onclick="toggleWishlistSimulate('${w.id}')"><span><input type="checkbox" ${w.isSimulated ? 'checked' : ''} onclick="event.stopPropagation(); toggleWishlistSimulate('${w.id}')"> <b>${escapeHTML(w.name)}</b></span><span class="serif-num">$${formatNumberWithComma(tot)} <button class="emoji-btn" style="color:var(--brick);" onclick="event.stopPropagation(); deleteWishlistItem('${w.id}')">✕</button></span></div>`;
    }).join('');
    let sim = projW - cost, el = document.getElementById('wlDashSimWealth');
    el.innerText = formatMoney(sim); el.style.color = sim < 0 ? 'var(--brick)' : 'var(--text-main)';
}
window.toggleWishlistSimulate = function(id) { let i = appData.wishlist.find(x => x.id === id); if (i) { i.isSimulated = !i.isSimulated; saveToStorage(); renderWishlistView(); } };
window.toggleAllWishlist = function(st) { appData.wishlist.forEach(i => i.isSimulated = st); saveToStorage(); renderWishlistView(); };
window.deleteWishlistItem = function(id) { customConfirm('確定刪除此願望？', () => { takeSnapshot(); appData.wishlist = appData.wishlist.filter(x => x.id !== id); saveToStorage(); renderWishlistView(); }); };
window.openAddWishlistModal = function() {
    showModal(`<div class="modal-title">新增願望</div><input type="text" id="nwlName" class="modal-input" placeholder="想買咩？" style="margin-bottom:10px;"><input type="text" id="nwlAmt" inputmode="none" class="modal-input tabular" placeholder="金額..." style="margin-bottom:16px;"><div class="modal-2x2-grid"><button class="modal-2x2-btn btn-earth-close" onclick="closeModal()">取消</button><button class="modal-2x2-btn btn-earth-primary" onclick="let n=document.getElementById('nwlName').value.trim(), a=getValidNumber(document.getElementById('nwlAmt').value); if(!n||!a)return; takeSnapshot(); appData.wishlist.push({id:generateId(),name:applyAutoEmoji(n),mode:'total',amountInput:String(a),installments:1,startMonth:currentMonth,startYear:wlAsAtYear,isSimulated:false,savedAmount:0,savingsHistory:[]}); saveToStorage(); closeModal(); renderWishlistView();">加入</button></div>`);
};

// ================= 啟動引擎 =================
initCoreShell('budget');
loadCoreData();
if (pruneOldMonths(true)) saveToStorage();
switchView('budget');
// ================= 左右滑動 (Swipe) 轉月份 =================
let touchStartX = 0, touchStartY = 0;
document.addEventListener('touchstart', e => {
    touchStartX = e.changedTouches[0].screenX;
    touchStartY = e.changedTouches[0].screenY;
}, { passive: true });

document.addEventListener('touchend', e => {
    if (document.querySelector('.modal-overlay.show') || e.target.closest('.month-scroll-container') || e.target.closest('.item-actions-grid')) return;
    let dx = touchStartX - e.changedTouches[0].screenX;
    let dy = touchStartY - e.changedTouches[0].screenY;
    if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy)) {
        shiftMonthBySwipe(dx > 0 ? 1 : -1);
    }
}, { passive: true });

function shiftMonthBySwipe(offset) {
    let baseY = (appData.settings && appData.settings.activeYear) ? appData.settings.activeYear : realCurrentYear;
    let baseM = (appData.settings && appData.settings.activeMonth) ? appData.settings.activeMonth : realCurrentMonth;
    let minKeepAbs = (baseY * 12 + baseM) - 1;

    if (currentView === 'budget') {
        let abs = displayYear * 12 + currentMonth + offset;
        if (abs < minKeepAbs) return;
        displayYear = Math.floor((abs - 1) / 12); currentMonth = (abs - 1) % 12 + 1;
        saveToStorage(); initYear(displayYear); switchView('budget');
    } else if (currentView === 'savings') {
        let abs = wealthData.asAtYear * 12 + wealthData.asAtMonth + offset;
        if (abs < minKeepAbs) return;
        wealthData.asAtYear = Math.floor((abs - 1) / 12); wealthData.asAtMonth = (abs - 1) % 12 + 1;
        wlAsAtYear = wealthData.asAtYear; wlAsAtMonth = wealthData.asAtMonth;
        saveToStorage(); renderAllViews();
    } else if (currentView === 'wishlist') {
        let abs = wlAsAtYear * 12 + wlAsAtMonth + offset;
        if (abs < minKeepAbs) return;
        wlAsAtYear = Math.floor((abs - 1) / 12); wlAsAtMonth = (abs - 1) % 12 + 1;
        wealthData.asAtYear = wlAsAtYear; wealthData.asAtMonth = wlAsAtMonth;
        renderAllViews();
    }

    let box = document.getElementById(currentView + 'View');
    if (box) {
        box.classList.remove('slide-in-right', 'slide-in-left');
        void box.offsetWidth;
        box.classList.add(offset > 0 ? 'slide-in-right' : 'slide-in-left');
    }
}
