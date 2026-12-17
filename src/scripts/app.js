import {indexProducts, labels, loadCatalog, matchRanges, normalize, search} from './catalog.js';
import {emptyInventory, makeBatch, putStock, specification, storageKey, totals, uid, units} from './inventory.js';
import {batchWorkbooks, downloadBatch} from './export.js';

const $ = id => document.getElementById(id);
const query = $('query');
const dialog = $('dialog');
const escapeHTML = value => String(value).replace(/[&<>"']/g, char => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
})[char]);
const icon = name => `<svg aria-hidden="true"><use href="vendor/icons.svg#${name}"/></svg>`;
document.querySelectorAll('[data-icon]').forEach(el => el.outerHTML = icon(el.dataset.icon));
const formatTime = date => new Date(date).toLocaleTimeString('zh-CN', {hour12:false});
const formatDate = date => new Date(date).toLocaleString('sv-SE').slice(0,16);
const formatCount = n => n.toLocaleString('zh-CN');
const activeBatch = (store = state) => store.batches.find(b => b.id === store.active);

let state;
let rawState;
let catalog;
let catalogIndex;
let products;
let searchIndex;
let ready = false;
let statusMessage;
let toastTimer;
let batchConfetti;

function toast(text) {
  $('toast').textContent = text;
  $('toast').hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => $('toast').hidden = true, 2800);
}

function celebrateBatch() {
  if (!window.confetti || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  batchConfetti ??= window.confetti.create($('batchConfetti'), {resize: true, useWorker: true});
  const options = {
    particleCount: 70,
    spread: 78,
    startVelocity: 70,
    ticks: 150,
    colors: ['#6749e9', '#f3b42c', '#19a784', '#ee5686', '#4e8fec']
  };
  batchConfetti({...options, angle: 58, origin: {x: 0.02, y: 0.79}});
  batchConfetti({...options, angle: 122, origin: {x: 0.98, y: 0.79}});
}

function displayText(value, query = '', field = 'name') {
  const ranges = matchRanges(value, query, field);
  function renderSegment(start, end) {
    let html = '';
    let cursor = start;
    for (const match of ranges) {
      if (match.end <= start || match.start >= end) continue;
      const left = Math.max(start, match.start);
      const right = Math.min(end, match.end);
      html += escapeHTML(value.slice(cursor, left));
      html += '<mark>' + escapeHTML(value.slice(left, right)) + '</mark>';
      cursor = right;
    }
    return html + escapeHTML(value.slice(cursor, end));
  }

  if (field !== 'name') return renderSegment(0, value.length);
  let html = '';
  let cursor = 0;
  for (const part of value.matchAll(/\[[^\]]+\]|［[^］]+］|【[^】]+】/gu)) {
    html += renderSegment(cursor, part.index);
    cursor = part.index + part[0].length;
    html += '<span class="qualifier">' + renderSegment(part.index, cursor) + '</span>';
  }
  return html + renderSegment(cursor, value.length);
}

function tags(item) {
  const types = item.types.length ? item.types : ['normal'];
  return '<span class="tags">' + types.map(type =>
    `<span class="tag ${type}">${labels[type] || '普通'}</span>`).join('') + '</span>';
}

function updateIndex() {
  products = new Map([...catalog, ...state.customs].map(item => [item.id, item]));
  searchIndex = [...catalogIndex, ...indexProducts(state.customs)];
}

function previewInfo(kind, title, detail) {
  return `data-preview="${kind}" data-preview-name="${escapeHTML(title)}" data-preview-detail="${escapeHTML(detail)}"`;
}

function batchInfo(batch) {
  const {kinds, count} = totals(batch);
  return `有 ${formatCount(count)} 件物品（共 ${formatCount(kinds)} 种）`;
}

function chemicalInfo(product) {
  const categories = product.types.map(type => labels[type]).join(' / ') || '普通';
  const detail = [categories, product.casNumbers.join(' / ')].filter(Boolean).join(' · ');
  return previewInfo('chemical', product.name, detail);
}

function compactSpec(spec) {
  return spec.replace(/^(\d+(?:\.\d+)?)\s+(mL|L|μL|g|mg|kg|μg|个)$/, '$1$2');
}

function stockLog(batch, action, product, row) {
  return {batch: batch.name, action, name: product.name, spec: row.spec, quantity: row.quantity};
}

function logContent(log, batchDetails) {
  let entry = log.stock;
  if (!entry) {
    // Older versions saved stock events as a single sentence.
    const match = log.text.match(/^(.+?) · (已登记|已更新|已删除) (.+) · (.+?)(?:，共 | × )(\d+)(?: 件)?$/);
    if (!match) return escapeHTML(log.text);
    const [, batch, action, name, spec, quantity] = match;
    entry = {batch, action, name, spec, quantity};
  }
  const {batch, action, name, spec, quantity} = entry;
  const amount = compactSpec(spec) + ' × ' + quantity;
  const label = name.replace(/[＞>＜<≤≥]/g, sign => ' ' + sign.normalize('NFKC') + ' ').replace(/ +/g, ' ');
  const cabinet = previewInfo('batch', batch, batchDetails.get(batch) || '历史批次');
  const chemical = previewInfo('chemical', name, batch);
  return `<span class="log-batch" ${cabinet}>@${escapeHTML(batch)}</span> ${escapeHTML(action)} <code ${chemical}>${escapeHTML(label)}</code> ${escapeHTML(amount)}`;
}

function renderLogs() {
  const batchDetails = new Map(state.batches.map(batch => [batch.name, batchInfo(batch)]));
  const latest = state.logs[0] || statusMessage;
  const ticker = document.querySelector('.ticker');
  const previous = ticker.querySelector('.log-line');
  const line = document.createElement('span');
  line.className = 'log-line';
  const time = latest ? '[' + formatTime(latest.at) + ']' : '';
  line.innerHTML = `<time id="time">${time}</time><span id="message">${latest ? logContent(latest, batchDetails) : '暂无操作日志'}</span>`;
  const animate = ready && latest && !matchMedia('(prefers-reduced-motion: reduce)').matches;
  ticker.replaceChildren(line);
  if (animate) {
    previous.className = 'outgoing';
    previous.setAttribute('aria-hidden', 'true');
    previous.querySelectorAll('[id]').forEach(el => el.removeAttribute('id'));
    ticker.append(previous);
    previous.addEventListener('animationend', () => previous.remove(), {once: true});
    line.classList.add('incoming');
  }
  $('logs').innerHTML = state.logs.map(log =>
    `<div><time>${formatDate(log.at).slice(5,10)} ${formatTime(log.at)}</time><span>${logContent(log, batchDetails)}</span></div>`
  ).join('') || '<div>暂无操作日志</div>';
  $('clearLogs').disabled = !state.logs.length;
  $('logs').scrollTop = 0;
}

function save(change) {
  if (!ready) throw new Error('目录尚未就绪，请刷新后重试');
  const next = structuredClone(state);
  const event = change(next);
  if (event) {
    const content = typeof event === 'string' ? {text: event} : {stock: event};
    next.logs.unshift({at: Date.now(), ...content});
    next.logs.length = Math.min(next.logs.length, 500);
  }
  const data = JSON.stringify(next);
  if (localStorage.getItem(storageKey) !== rawState) {
    throw new Error('其他页面已更新库存，请刷新后重试');
  }
  try {
    localStorage.setItem(storageKey, data);
  } catch {
    throw new Error('无法保存，请检查浏览器存储空间和权限');
  }
  rawState = data;
  state = next;
  statusMessage = null;
  updateIndex();
  render();
}

function showFilter(show) {
  $('filterBar').hidden = !show;
  $('filterButton').setAttribute('aria-expanded', String(show));
  if (show) $('filter').focus();
  else {
    $('filter').value = '';
    $('filterType').value = '';
  }
  filterRows();
}
function filterRows() {
  const batch = activeBatch();
  const text = normalize($('filter').value);
  const type = $('filterType').value;
  const matches = text ? new Map(search(searchIndex, text).map(result => [result.product.id, result.alias])) : null;
  let visible = 0;
  batch.rows.forEach((row, index) => {
    const product = products.get(row.productId);
    const types = product.types;
    const correctType = !type || (type === 'normal' ? !types.length : types.includes(type));
    const found = !matches || matches.has(row.productId) || normalize(row.spec).includes(text);
    const element = $('stocks').children[index];
    element.hidden = !correctType || !found;
    if (element.hidden) return;
    visible++;
    const alias = matches?.get(row.productId);
    const detail = [alias && '别名 ' + displayText(alias, text), product.custom && '自定义'].filter(Boolean);
    element.querySelector('.chemical').innerHTML = displayText(product.name, text)
      + (detail.length ? '<small>' + detail.join(' · ') + '</small>' : '');
    element.querySelector('.cas').innerHTML = product.casNumbers.map(cas => displayText(cas, text, 'cas')).join(' / ') || '—';
    element.querySelector('.spec').innerHTML = displayText(row.spec, text, 'spec');
  });
  $('noMatches').hidden = !batch.rows.length || visible > 0;
}
$('filterButton').onclick = () => showFilter($('filterBar').hidden);
$('closeFilter').onclick = () => showFilter(false);
$('filter').oninput = $('filterType').onchange = () => {
  $('stockTable').scrollTop = 0;
  filterRows();
};

function render() {
  const batch = activeBatch();
  const {count} = totals(batch);
  $('batchName').textContent = batch.name;
  $('chooseBatch').setAttribute('aria-label', batch.name + ' · 切换批次');
  Object.assign($('chooseBatch').dataset, {
    preview: 'batch', previewName: batch.name, previewDetail: batchInfo(batch)
  });
  $('counts').innerHTML = `合计：<b>${formatCount(count)}</b>`;
  $('empty').hidden = batch.rows.length > 0;
  $('stocks').innerHTML = batch.rows.map(row => {
    const product = products.get(row.productId);
    return `<div class="row" data-id="${row.id}" ${chemicalInfo(product)}>
      <span class="chemical" tabindex="-1" data-preview-focus></span>
      <span class="cas"></span>
      ${tags(product)}
      <span class="spec"></span><span class="amount">${formatCount(row.quantity)}</span>
      <span class="actions">
        <button class="icon-button" title="编辑" aria-label="编辑库存" data-action="edit">${icon('pencil')}</button>
        <button class="icon-button danger-text" title="删除" aria-label="删除库存" data-action="remove">${icon('trash-2')}</button>
      </span>
    </div>`;
  }).join('');
  $('filterButton').hidden = batch.rows.length === 0;
  if (!batch.rows.length) showFilter(false);
  else filterRows();
  $('picker').innerHTML = state.batches.map(b => `<button data-batch="${b.id}" ${previewInfo('batch', b.name, batchInfo(b))} class="${b.id === batch.id ? 'current' : ''}">${escapeHTML(b.name)} ${b.id === batch.id ? icon('check') : ''}</button>`).join('');
  $('batchList').innerHTML = state.batches.map(b => {
    const stats = totals(b);
    const isActive = b.id === batch.id;
    return `<div class="row" data-id="${b.id}" ${previewInfo('batch', b.name, batchInfo(b))}>
      <span class="chemical">${escapeHTML(b.name)}${isActive ? '<small>当前批次</small>' : ''}</span>
      <span class="kinds">${formatCount(stats.kinds)}</span><span class="amount">${formatCount(stats.count)}</span>
      <time>${formatDate(b.updated)}</time>
      <span class="actions">
        <button class="button${isActive ? ' primary' : ''}" data-action="open">${isActive ? '继续登记' : '开始登记'}</button>
        <button class="button" data-action="download">${icon('upload')}导出</button>
        <button class="icon-button" title="重命名" aria-label="重命名" data-action="rename">${icon('pencil')}</button>
        <button class="icon-button danger-text" title="删除批次" aria-label="删除批次" data-action="delete">${icon('trash-2')}</button>
      </span>
    </div>`;
  }).join('');
  renderLogs();
}

function openPicker(show) {
  $('picker').hidden = !show;
  $('chooseBatch').setAttribute('aria-expanded', String(show));
}
function openLogs(show) {
  if (show) $('toast').hidden = true;
  $('logPanel').hidden = !show;
  $('toggleLog').setAttribute('aria-expanded', String(show));
}
const views = {registration: 'registerTab', management: 'batchTab'};
function page(view) {
  for (const [section, tab] of Object.entries(views)) {
    $(section).hidden = section !== view;
    if (section === view) $(tab).setAttribute('aria-current', 'page');
    else $(tab).removeAttribute('aria-current');
  }
  hideOptions();
  openPicker(false);
  openLogs(false);
}
for (const [view, tab] of Object.entries(views)) {
  $(tab).onclick = () => page(view);
}
$('aboutTab').onclick = $('footerAbout').onclick = () => {
  hideOptions();
  openPicker(false);
  openLogs(false);
  $('about').showModal();
};
$('toggleLog').onclick = () => openLogs($('logPanel').hidden);
$('clearLogs').onclick = () => {
  modal('清空操作日志', '<p>确定清空所有批次的操作日志？库存记录会保留。</p>', '清空', () => {
    save(next => { next.logs = []; });
    return () => openLogs(true);
  }, true);
};
$('chooseBatch').onclick = () => openPicker($('picker').hidden);
document.addEventListener('pointerdown', event => {
  if (!event.target.closest('#lookup')) hideOptions();
  if (!event.target.closest('.batch-title')) openPicker(false);
  if (!event.target.closest('footer')) openLogs(false);
});
document.addEventListener('keydown', event => {
  if (dialog.open || $('about').open) return;
  if (event.key === 'Escape') {
    hideOptions();
    openPicker(false);
    openLogs(false);
  }
  if (event.key === '/' && !event.target.matches('input, select') && !$('registration').hidden) {
    event.preventDefault();
    query.focus();
  }
});

let results = [];
let selected = 0;
function hideOptions() {
  $('suggestions').hidden = true;
  query.setAttribute('aria-expanded','false');
  query.removeAttribute('aria-activedescendant');
}

function highlight(index) {
  const previous = $('options').children[selected];
  if (previous) previous.setAttribute('aria-selected','false');
  selected = index;
  while (index < results.length && index >= $('options').childElementCount) {
    appendResults($('options').childElementCount);
  }
  const target = $('options').children[index];
  $('createFromQuery').classList.toggle('selected', !target);
  if (target) {
    target.setAttribute('aria-selected','true');
    target.scrollIntoView({block:'nearest'});
    query.setAttribute('aria-activedescendant',target.id);
  } else query.removeAttribute('aria-activedescendant');
}

function appendResults(start) {
  const text = query.value.trim();
  const choices = results.slice(start, start + 40).map(({product, alias}, offset) => {
    const i = start + offset;
    const detail = [
      alias && '别名 ' + displayText(alias, text),
      ...product.casNumbers.map(cas => displayText(cas, text, 'cas')),
      product.custom && '自定义'
    ].filter(Boolean).join(' · ');
    return `<div id="option-${i}" class="option" role="option" aria-selected="false" data-index="${i}" ${chemicalInfo(product)}>
      <span><b>${displayText(product.name, text)}</b>${detail ? '<small>' + detail + '</small>' : ''}</span>
      ${tags(product)}
    </div>`;
  });
  $('options').insertAdjacentHTML('beforeend', choices.join(''));
}

$('options').onscroll = () => {
  const box = $('options');
  if (box.childElementCount < results.length && box.scrollHeight - box.scrollTop - box.clientHeight < 180) {
    appendResults(box.childElementCount);
  }
};

function suggest() {
  if (!ready) return;
  const text = query.value.trim();
  $('clear').hidden = !text;
  results = text ? search(searchIndex, text) : [];
  selected = 0;
  $('options').replaceChildren();
  appendResults(0);
  $('createFromQuery').innerHTML = icon('plus') + '<span>' + (text ? '创建自定义化学品「' + escapeHTML(text) + '」' : '创建自定义化学品') + '</span>';
  $('suggestions').hidden = false;
  query.setAttribute('aria-expanded','true');
  $('options').scrollTop = 0;
  highlight(0);
}

function choose(index) {
  const product = results[index]?.product;
  hideOptions();
  if (product) {
    query.value = product.name;
    $('clear').hidden = false;
  }
  stockDialog(product);
}
query.oninput = suggest;
query.onfocus = () => { if (query.value.trim()) suggest(); };
query.onclick = () => { if ($('suggestions').hidden) suggest(); };
query.onkeydown = event => {
  if (event.isComposing || event.keyCode === 229) return;
  if (['ArrowDown','ArrowUp'].includes(event.key)) {
    event.preventDefault();
    if ($('suggestions').hidden) return suggest();
    const step = event.key === 'ArrowDown' ? 1 : -1;
    highlight((selected + step + results.length + 1) % (results.length + 1));
  }
  if (event.key === 'Tab' && !event.shiftKey && !$('suggestions').hidden && results[selected]) {
    event.preventDefault();
    const chosen = results[selected].product;
    query.value = chosen.name;
    suggest();
    highlight(results.findIndex(result => result.product.id === chosen.id));
  }
};
$('options').onclick = event => {
  const option = event.target.closest('[data-index]');
  if (option) choose(Number(option.dataset.index));
};
$('options').onpointermove = event => {
  const option = event.target.closest('[data-index]');
  if (option && event.pointerType === 'mouse' && selected !== Number(option.dataset.index)) highlight(Number(option.dataset.index));
};
$('searchForm').onsubmit = event => {
  event.preventDefault();
  if (!ready) return;
  if ($('suggestions').hidden) suggest();
  choose(selected);
};
$('createFromQuery').onclick = () => {
  hideOptions();
  stockDialog();
};
function resetQuery() {
  query.value = '';
  $('clear').hidden = true;
  hideOptions();
}
$('clear').onclick = () => {
  resetQuery();
  query.focus();
};

function modal(title, fields, submitText, callback, danger = false) {
  hideOptions();
  openLogs(false);
  openPicker(false);
  $('dialogTitle').textContent = title;
  $('fields').innerHTML = fields;
  $('toast').hidden = true;
  $('error').textContent = '';
  $('submit').textContent = submitText;
  $('submit').classList.toggle('danger', danger);
  $('cancel').hidden = !callback;
  $('editor').onsubmit = event => {
    event.preventDefault();
    try {
      const done = callback?.(new FormData($('editor')));
      dialog.close();
      done?.();
    } catch (error) {
      $('error').textContent = error.message;
    }
  };
  dialog.showModal();
  const input = dialog.querySelector('input:not([type=checkbox])');
  if (input) {
    input.focus();
    input.select();
  } else if (danger) $('cancel').focus();
}
$('cancel').onclick = $('close').onclick = () => dialog.close();
$('help').onclick = () => modal('使用帮助', `
  <p><b>检索与登记</b><br>按 / 聚焦搜索。可输入名称、别名、全拼、拼音首字母或 CAS 号。用 ↑ ↓ 选择，Tab 补全，回车登记。</p>
  <p><b>悬浮信息卡</b><br>电脑上将鼠标移到条目上。手机上轻点库存里的药品名称、批次管理里的批次名称或日志标签，再点一下即可关闭。</p>
  <p><b>合并与补录</b><br>同批次、同一药品的等量规格自动累加。编辑数量时填写新的总数。编辑自定义药品资料会同步到所有批次。</p>
  <p><b>批次与导出</b><br>库存保存在当前浏览器的本站点下。导出默认全选，选一份直接下载 Excel，选多份下载 ZIP。普通化学品表收录未标记任何目录的药品，各目录独立归类，总表中每项规格出现一次。</p>
  <p><b>分类依据</b><br>目录来自易制毒（2025）、易制爆（2017）及危化品（2015 版，2026 调整）。请选择符合名称、浓度和形态的条目，自定义记录按勾选分类。</p>`, '知道了');

function customFields(product) {
  const input = query.value.trim();
  const isCas = /^\d{2,7}-\d\d-\d$/.test(input);
  const name = product?.name ?? (isCas ? '' : input);
  const cas = product?.casNumbers.join('；') ?? (isCas ? input : '');
  return `
    <label>药品名称<input name="name" maxlength="200" required placeholder="输入药品名称" value="${escapeHTML(name)}"></label>
    <label>别名<input name="aliases" maxlength="1000" placeholder="选填，多个别名用分号分隔" value="${escapeHTML(product?.aliases.join('；') || '')}"></label>
    <label>CAS 号<input name="cas" maxlength="250" placeholder="选填，多个编号用分号分隔" value="${escapeHTML(cas)}"></label>
    <fieldset>${Object.entries(labels).map(([type, label]) => `<label><input type="checkbox" name="type" value="${type}" ${product?.types.includes(type) ? 'checked' : ''}>${label}</label>`).join('')}</fieldset>
    <span class="classification" id="classHint">未勾选时归入普通化学品</span>`;
}

function readCustom(form, original) {
  const name = form.get('name').trim();
  if (!name) throw new Error('请填写药品名称');
  if (state.customs.some(item => item.id !== original?.id && normalize(item.name) === normalize(name))) {
    throw new Error('已有同名自定义化学品，请从联想结果选择该条目');
  }
  const aliases = form.get('aliases').split(/[;；、]/).map(a => a.trim()).filter(Boolean);
  const casNumbers = form.get('cas').normalize('NFKC').split(/[;,、\s]+/).filter(Boolean);
  if (casNumbers.some(cas => !/^\d{2,7}-\d{2}-\d$/.test(cas))) throw new Error('CAS 号格式应为 2–7 位数字、两位数字和一位数字，用短横线连接');
  return {id: original?.id || uid(), name, custom: true, aliases: [...new Set(aliases)],
    casNumbers: [...new Set(casNumbers)], types: form.getAll('type')};
}

function stockDialog(item, row) {
  const custom = !item || item.custom;
  const details = custom ? customFields(item) : `
    <div class="editor-name">${displayText(item.name)}
      ${item.aliases.length ? '<small>别名　' + item.aliases.map(alias => displayText(alias)).join('；') + '</small>' : ''}
      ${item.casNumbers.length ? '<small>CAS　' + escapeHTML(item.casNumbers.join(' / ')) + '</small>' : ''}
      ${tags(item)}
      ${item.notes.length ? '<p>' + escapeHTML(item.notes.join('；')) + '</p>' : ''}
    </div>`;
  const standard = row?.spec.match(/^(\d+(?:\.\d+)?)\s*(mg|g|kg|mL|L|个)$/);
  const unit = standard ? standard[2] : row ? 'other' : 'mL';
  const value = standard ? standard[1] : row?.spec || '';
  const title = row ? '编辑库存' : custom ? '创建自定义化学品' : '登记库存';
  if (document.activeElement === query) {
    // Restore the search on cancellation without refocusing it during a successful registration.
    query.blur();
    dialog.addEventListener('close', () => {
      if (!dialog.open && document.activeElement === document.body) query.focus();
    }, {once: true});
  }
  modal(title, details + `
    <div class="inline">
      <label>规格<input id="spec" name="spec" maxlength="60" required value="${escapeHTML(value)}"></label>
      <label class="unit">单位<select id="unit" name="unit">${units.map(u =>
        `<option value="${u}" ${u === unit ? 'selected' : ''}>${u === 'other' ? '其他' : u}</option>`).join('')}</select></label>
      <label class="quantity">数量<span class="stepper">
        <button type="button" id="less" aria-label="减少数量">${icon('minus')}</button>
        <input name="quantity" id="quantity" required type="number" min="1" step="1" value="${row?.quantity || 1}">
        <button type="button" id="more" aria-label="增加数量">${icon('plus')}</button>
      </span></label>
    </div>
    <label class="target">登记批次<select id="target" name="target" ${row ? 'disabled' : ''}>${state.batches.map(b =>
      `<option value="${b.id}" ${b.id === state.active ? 'selected' : ''}>${escapeHTML(b.name)}</option>`).join('')}</select></label>
  `, row ? '保存修改' : '确认登记', form => {
    const product = custom ? readCustom(form, item) : item;
    const spec = specification(form.get('spec'), form.get('unit'));
    const quantity = Number(form.get('quantity'));
    let message;
    let saved;
    save(next => {
      if (custom) {
        const index = next.customs.findIndex(c => c.id === product.id);
        if (index < 0) next.customs.push(product);
        else {
          next.customs[index] = product;
          for (const b of next.batches) {
            if (b.rows.some(r => r.productId === product.id)) b.updated = Date.now();
          }
        }
      }
      next.active = form.get('target') || next.active;
      const batch = activeBatch(next);
      saved = putStock(batch, product.id, spec, quantity, row?.id);
      message = (row ? '已更新' : '已登记') + product.name + '，' + compactSpec(saved.spec) + '，共' + saved.quantity + '件';
      return stockLog(batch, row ? '已更新' : '已登记', product, saved);
    });
    return () => {
      if (!row) {
        showFilter(false);
        resetQuery();
        const stocked = $('stocks').querySelector(`[data-id="${CSS.escape(saved.id)}"]`);
        stocked.scrollIntoView({block: 'nearest'});
        stocked.querySelector('.chemical').focus({preventScroll: true});
      }
      toast(message);
    };
  });
  if (custom && !item) {
    const name = $('editor').elements.namedItem('name');
    const boxes = [...$('fields').querySelectorAll('[name="type"]')];
    function prefillTypes() {
      const key = normalize(name.value);
      const exact = catalog.filter(entry => normalize(entry.name) === key || entry.aliases.some(alias => normalize(alias) === key));
      const match = exact.length === 1 ? exact[0] : null;
      for (const box of boxes) box.checked = !!match?.types.includes(box.value);
      $('classHint').textContent = match ? '已按目录中的名称或别名勾选分类，可修改' : '未勾选时归入普通化学品';
    }
    prefillTypes();
    name.oninput = prefillTypes;
    for (const box of boxes) box.onchange = () => {
      name.oninput = null;
      $('classHint').textContent = '未勾选时归入普通化学品';
    };
  }
  function changeUnit() {
    const other = $('unit').value === 'other';
    $('spec').placeholder = other ? '如 20 支/盒' : '输入数值';
    $('spec').inputMode = other ? 'text' : $('unit').value === '个' ? 'numeric' : 'decimal';
  }
  $('unit').onchange = changeUnit;
  changeUnit();
  $('less').onclick = () => $('quantity').stepDown();
  $('more').onclick = () => $('quantity').stepUp();
}

$('stocks').onclick = event => {
  const action = event.target.closest('button')?.dataset.action;
  if (!action) return;
  const id = event.target.closest('.row').dataset.id;
  const row = activeBatch().rows.find(r => r.id === id);
  const item = products.get(row.productId);
  if (action === 'edit') return stockDialog(item, row);
  modal('删除库存', `<p>从当前批次删除「${escapeHTML(item.name)}」的 ${escapeHTML(row.spec)} 库存，共 ${row.quantity} 件？</p>`, '删除', () => {
    save(next => {
      const batch = activeBatch(next);
      batch.rows = batch.rows.filter(r => r.id !== id);
      batch.updated = Date.now();
      return stockLog(batch, '已删除', item, row);
    });
  }, true);
};

function openBatch(batch, {focusSearch = true} = {}) {
  try {
    if (batch.id !== state.active) {
      save(next => {
        next.active = batch.id;
        return '已切换至批次「' + batch.name + '」';
      });
    }
    page('registration');
    showFilter(false);
    $('stockTable').scrollTop = 0;
    resetQuery();
    if (focusSearch) query.focus();
  } catch (error) { toast(error.message); }
}
function batchDialog(batch) {
  const title = batch ? '重命名批次' : '新建批次';
  modal(title, `<label>批次名称<input name="batchName" required maxlength="60" value="${escapeHTML(batch?.name || '')}" placeholder="例如：木柜子 1"></label>`, batch ? '保存' : '创建并登记', form => {
    const name = form.get('batchName').trim();
    if (!name) throw new Error('请填写批次名称');
    if (state.batches.some(b => b.id !== batch?.id && normalize(b.name) === normalize(name))) throw new Error('批次名称已存在');
    save(next => {
      if (batch) {
        Object.assign(next.batches.find(b => b.id === batch.id), {name, updated: Date.now()});
        return '批次「' + batch.name + '」已更名为「' + name + '」';
      }
      const created = makeBatch(name);
      next.batches.unshift(created);
      next.active = created.id;
      return '已新建批次「' + name + '」';
    });
    if (!batch) return () => {
      openBatch(activeBatch(), {focusSearch: !matchMedia('(pointer: coarse)').matches});
      toast('🎉 已创建批次「' + name + '」');
      celebrateBatch();
    };
  });
}

function deleteBatch(batch) {
  modal('删除批次', `<p>确定删除「${escapeHTML(batch.name)}」和其中全部 ${totals(batch).count} 件库存？删除后无法恢复。</p>`, '删除批次', () => {
    save(next => {
      next.batches = next.batches.filter(b => b.id !== batch.id);
      if (!next.batches.length) next.batches.push(makeBatch('默认批次'));
      if (next.active === batch.id) next.active = next.batches[0].id;
      return '已删除批次「' + batch.name + '」';
    });
  }, true);
}

let exporting = false;

function exportDialog(batch, button) {
  if (exporting) return toast('正在导出，请稍候');
  const workbooks = batchWorkbooks(batch, products);
  const options = workbooks.map(({title, rows}) =>
    `<label><input type="checkbox" name="workbook" value="${title}" checked>
      <span>${title}.xlsx</span><small>共 ${formatCount(rows.length)} 项</small></label>`
  ).join('');
  modal('导出批次', `<fieldset class="export-options"><legend>选择要导出的表格</legend>${options}</fieldset>`, '导出', form => {
    const selected = form.getAll('workbook');
    if (!selected.length) throw new Error('请至少选择一张表格');
    return () => exportBatch(batch, button, workbooks.filter(({title}) => selected.includes(title)));
  });
  const fieldset = $('fields').querySelector('.export-options');
  fieldset.querySelector('input').focus();
  fieldset.onchange = () => $('error').textContent = '';
}

async function exportBatch(batch, button, workbooks) {
  exporting = true;
  const html = button.innerHTML;
  button.disabled = true;
  button.textContent = '正在导出…';
  try {
    await downloadBatch(batch.name, products, workbooks);
    const result = workbooks.length + ' 份 Excel';
    toast('已生成 ' + result + ' 文件');
    save(() => '已导出批次「' + batch.name + '」 · ' + result);
  } catch (error) {
    toast('导出提示：' + error.message);
  } finally {
    exporting = false;
    button.disabled = false;
    button.innerHTML = html;
  }
}
$('export').onclick = event => exportDialog(activeBatch(), event.currentTarget);
$('picker').onclick = event => {
  const id = event.target.closest('button')?.dataset.batch;
  if (id) openBatch(state.batches.find(b => b.id === id));
};
for (const button of document.querySelectorAll('[data-action="new"]')) button.onclick = () => batchDialog();
$('batchList').onclick = event => {
  const button = event.target.closest('button');
  if (!button) return;
  const id = button.closest('.row').dataset.id;
  const batch = state.batches.find(b => b.id === id);
  switch (button.dataset.action) {
    case 'open': openBatch(batch); break;
    case 'rename': batchDialog(batch); break;
    case 'delete': deleteBatch(batch); break;
    case 'download': exportDialog(batch, button); break;
  }
};

window.addEventListener('storage', event => {
  if (event.key !== storageKey && event.key !== null) return;
  if (dialog.open) {
    $('error').textContent = '另一页面已更新库存，请关闭对话框后重试';
    dialog.addEventListener('close', () => location.reload(), {once:true});
  } else location.reload();
});

async function start() {
  const progress = $('catalogProgress');
  const controls = document.querySelectorAll('main button, nav button, #toggleLog');
  controls.forEach(button => button.disabled = true);
  try {
    const data = await loadCatalog();
    catalog = data.products;
    catalogIndex = indexProducts(catalog);
    rawState = localStorage.getItem(storageKey);
    state = rawState === null ? emptyInventory() : JSON.parse(rawState);
    if (rawState === null) {
      rawState = JSON.stringify(state);
      localStorage.setItem(storageKey, rawState);
    }
    updateIndex();
    statusMessage = {at:Date.now(), text:'目录已就绪，已加载 ' + formatCount(data.count) + ' 条化学品记录'};
    render();
    ready = true;
    query.disabled = false;
    controls.forEach(button => button.disabled = false);
  } catch (error) {
    $('saved').textContent = '加载失败';
    $('message').textContent = '请检查本地数据和站点存储权限后刷新。' + error.message;
    console.error(error);
  } finally {
    progress.hidden = true;
  }
}
start();
