export const labels = { drug: '易制毒', explosive: '易制爆', hazard: '危化品' };
const sources = { drug: 'drugPrecursors', explosive: 'explosivePrecursors', hazard: 'hazardousChemicals' };

export function normalize(text) {
  return text.normalize('NFKC').toLowerCase().replace(/\s+/g, '').replace(/[‐‑–−]/g, '-');
}

export async function loadCatalog(onProgress) {
  const entries = Object.entries(sources);
  let loaded = 0;
  const groups = await Promise.all(entries.map(async ([type, file]) => {
    const response = await fetch(new URL(`../data/${file}.json`, import.meta.url));
    if (!response.ok) throw new Error('无法读取 ' + file);
    const rows = await response.json();
    loaded++;
    onProgress?.(loaded, entries.length);
    return { type, rows };
  }));
  const byName = new Map();
  let count = 0;
  for (const {type, rows} of groups) {
    count += rows.length;
    for (const row of rows) {
      // Keep concentration and physical-state qualifiers distinct, even for shared CAS numbers.
      const key = row.name.normalize('NFKC').replace(/\s+/g, '')
        .replace(/\((含量[<>≥≤=][^()]+)\)$/, '[$1]');
      if (!byName.has(key)) {
        byName.set(key, {id: 'catalog:' + key, name: row.name, aliases: [], casNumbers: [], types: [], notes: []});
      }
      const product = byName.get(key);
      if (row.name !== product.name && !product.aliases.includes(row.name)) product.aliases.push(row.name);
      if (!product.types.includes(type)) product.types.push(type);
      product.aliases = [...new Set([...product.aliases, ...row.aliases])];
      product.casNumbers = [...new Set([...product.casNumbers, ...row.casNumbers])];
      if (row.category) product.notes.push('第' + ' 一二三'[row.category] + '类易制毒' + (row.isPharmaceutical ? '（药品类）' : ''));
      if (row.remarks) product.notes.push(row.remarks);
    }
  }
  // A unique, unqualified alias can connect a separate catalog entry to its main name.
  const aliasTargets = new Map();
  for (const product of byName.values()) {
    if (/[\[【]/.test(product.name)) continue;
    for (const alias of product.aliases) {
      const key = normalize(alias);
      aliasTargets.set(key, aliasTargets.has(key) ? null : product);
    }
  }
  for (const [key, item] of byName) {
    if (item.casNumbers.length || item.aliases.length || !item.types.includes('drug')) continue;
    const target = aliasTargets.get(normalize(item.name));
    if (!target || target.types.includes('drug')) continue;
    target.types.unshift('drug');
    target.notes.push(...item.notes);
    byName.delete(key);
  }
  return {products: [...byName.values()], count};
}

const phonetics = new Map();
function searchTerms(name) {
  const text = normalize(name);
  if (!phonetics.has(text)) {
    const parts = window.pinyinPro.pinyin(text, {toneType: 'none', type: 'all', nonZh: 'consecutive'});
    const syllables = parts.map(part => part.pinyin || part.origin);
    const full = syllables.join('');
    const initials = syllables.map(part => part[0]).join('');
    const terms = [...new Set([text, full, initials])];

    // Map pinyin and initials back to the normalized name, including runs of non-Chinese text.
    const fullMap = [];
    const initialMap = [];
    let offset = 0;
    parts.forEach(({origin, pinyin}, i) => {
      initialMap.push(offset);
      for (let j = 0; j < syllables[i].length; j++) {
        fullMap.push(pinyin ? offset : offset + j);
      }
      offset += origin.length;
    });
    phonetics.set(text, {terms, full, fullMap, initialMap});
  }
  return phonetics.get(text).terms;
}

// Return ranges in the unmodified display string, even for full-width text and compact CAS queries.
export function matchRanges(value, query, field = 'name') {
  let needle = normalize(query);
  if (!needle) return [];
  const compactCas = field === 'cas' && /^[\d-]+$/.test(needle);
  if (compactCas) needle = needle.replaceAll('-', '');
  if (!needle) return [];

  const starts = [];
  const ends = [];
  let offset = 0;
  for (const char of value) {
    const token = normalize(char);
    if (!(compactCas && token === '-')) {
      for (let i = 0; i < token.length; i++) {
        starts.push(offset);
        ends.push(offset + char.length);
      }
    }
    offset += char.length;
  }

  let text = normalize(value);
  if (compactCas) text = text.replaceAll('-', '');
  let positions;
  if (field === 'name' && !text.includes(needle)) {
    const entry = phonetics.get(text);
    const term = entry?.terms.find(term => term.includes(needle));
    if (!term) return [];
    text = term;
    positions = term === entry.full ? entry.fullMap : entry.initialMap;
  }
  const ranges = [];
  for (let at = text.indexOf(needle); at !== -1; at = text.indexOf(needle, at + needle.length)) {
    const last = at + needle.length - 1;
    const start = starts[positions ? positions[at] : at];
    const end = ends[positions ? positions[last] : last];
    if (start === undefined || end === undefined) continue;
    const previous = ranges.at(-1);
    if (previous && start <= previous.end) previous.end = end;
    else ranges.push({start, end});
  }
  return ranges;
}

export function indexProducts(products) {
  return products.map(product => ({
    product,
    terms: [product.name, ...product.aliases].map(searchTerms),
    numbers: product.casNumbers.map(normalize)
  }));
}

export function search(index, value) {
  const query = normalize(value);
  if (!query) return [];
  const digits = /^[\d-]+$/.test(query) && query.replaceAll('-', '');
  const found = [];
  for (const item of index) {
    let score = Infinity;
    let alias = '';
    if (digits) {
      for (const cas of item.numbers) {
        const compact = cas.replaceAll('-', '');
        if (compact === digits) score = 0;
        else if (compact.includes(digits)) score = Math.min(score, compact.startsWith(digits) ? 6 : 12);
      }
    }
    for (let i = 0; i < item.terms.length; i++) {
      const terms = item.terms[i];
      for (let j = 0; j < terms.length; j++) {
        const term = terms[j];
        const position = term.indexOf(query);
        if (position === -1) continue;
        const baseMatch = position === 0 && '[【('.includes(term[query.length]);
        const prefixRank = baseMatch ? 2 : position === 0 ? 6 : 12;
        const rank = (term === query ? 0 : prefixRank) + j * 2 + Number(i > 0);
        if (rank < score) {
          score = rank;
          alias = i ? item.product.aliases[i - 1] : '';
        }
      }
    }
    if (Number.isFinite(score)) found.push({product: item.product, alias, score});
  }
  return found.sort((a,b) => a.score - b.score || a.product.name.length - b.product.name.length);
}
