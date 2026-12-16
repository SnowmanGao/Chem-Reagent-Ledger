import {normalize} from './catalog.js';

export const storageKey = 'chemlog.inventory.v1';
export function uid() {
  return crypto.getRandomValues(new Uint32Array(4)).join('-');
}

export function makeBatch(name) {
  return {id: uid(), name, updated: Date.now(), rows: []};
}

export function emptyInventory() {
  const batch = makeBatch('默认批次');
  return {active: batch.id, batches: [batch], customs: [], logs: []};
}

export function totals(batch) {
  return {
    kinds: new Set(batch.rows.map(row => row.productId)).size,
    count: batch.rows.reduce((sum, row) => sum + row.quantity, 0)
  };
}

const scale = {kg: 9, g: 6, mg: 3, 'μg': 0, L: 6, mL: 3, 'μL': 0};
export const units = ['mL', 'L', 'g', 'mg', 'kg', '个', 'other'];

export function specification(value, unit) {
  const input = value.normalize('NFKC').trim();
  if (unit === '个') {
    if (!/^\d+$/.test(input) || !Number.isSafeInteger(Number(input)) || Number(input) < 1) {
      throw new Error('以个为单位时，规格需要填写正整数');
    }
    // Match earlier entries typed as a free-form count, keeping counts separate from mass.
    return {spec: Number(input) + ' 个', specKey: 'other:' + Number(input) + '个'};
  }
  if (unit === 'other') {
    if (!input) throw new Error('请填写规格');
    const simple = input.match(/^(\d*\.?\d+)\s*([a-zμ]+|个)$/i);
    const recognized = simple && [...Object.keys(scale), '个'].find(u => u.toLowerCase() === simple[2].toLowerCase());
    if (recognized) return specification(simple[1], recognized);
    return {spec: input, specKey: 'other:' + normalize(input)};
  }
  if (!/^\d*\.?\d+$/.test(input) || !(Number(input) > 0) || !Object.hasOwn(scale, unit)) {
    throw new Error('规格需要填写大于 0 的数值');
  }
  // Use decimal digits to avoid rounding errors when comparing equivalent units.
  const [whole, fraction = ''] = input.split('.');
  const integer = whole.replace(/^0+/, '') || '0';
  const decimal = fraction.replace(/0+$/, '');
  const digits = (integer + decimal).replace(/^0+/, '');
  const significant = digits.replace(/0+$/, '');
  const exponent = scale[unit] - decimal.length + digits.length - significant.length;
  const dimension = unit.endsWith('L') ? 'volume' : 'mass';
  return {
    spec: integer + (decimal ? '.' + decimal : '') + ' ' + unit,
    specKey: [dimension, significant, exponent].join(':')
  };
}

export function putStock(batch, productId, spec, quantity, editId) {
  if (!Number.isSafeInteger(quantity) || quantity <= 0) throw new Error('数量需要填写正整数');
  const existing = batch.rows.find(row => row.id === editId);
  if (editId && !existing) throw new Error('这条库存已变更，请重新打开');
  const other = batch.rows.find(row =>
    row.id !== editId && row.productId === productId && row.specKey === spec.specKey
  );
  if (other) {
    if (existing) batch.rows.splice(batch.rows.indexOf(existing), 1);
    other.quantity += quantity;
  } else if (existing) {
    Object.assign(existing, spec, {quantity});
  } else {
    batch.rows.unshift({id: uid(), productId, ...spec, quantity});
  }
  if (!Number.isSafeInteger(totals(batch).count)) throw new Error('批次数量超出可保存范围');
  batch.updated = Date.now();
  return other || existing || batch.rows[0];
}
