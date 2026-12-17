import {labels} from './catalog.js';

const groups = [
  ['普通化学品', item => item.types.length === 0],
  ['易制毒', item => item.types.includes('drug')],
  ['易制爆', item => item.types.includes('explosive')],
  ['危化品', item => item.types.includes('hazard')],
  ['总表', () => true]
];

export function batchWorkbooks(batch, products) {
  return groups.map(([title, match]) => ({
    title,
    rows: batch.rows.filter(row => match(products.get(row.productId)))
  }));
}

function loadLibrary(filename, globalName) {
  if (window[globalName]) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = new URL(`../vendor/${filename}`, import.meta.url).href;
    script.onload = resolve;
    script.onerror = () => reject(new Error('导出组件加载失败，请重试'));
    document.head.append(script);
  });
}

async function workbook(title, rows, products) {
  const book = new window.ExcelJS.Workbook();
  book.creator = 'ReagentLedger';
  const sheet = book.addWorksheet(title, {views: [{state: 'frozen', ySplit: 1}]});
  sheet.columns = [
    {header: '药品名', width: 42},
    {header: 'CAS 号', width: 30},
    {header: '规格', width: 22},
    {header: '数量', width: 12},
    {header: '是否为危化品', width: 20},
    {header: '危化品类型', width: 24}
  ];
  sheet.autoFilter = 'A1:F' + (rows.length + 1);
  for (const row of rows) {
    const item = products.get(row.productId);
    const hazard = item.types.includes('hazard');
    const special = item.types.filter(type => type !== 'hazard').map(type => labels[type]);
    const type = special.join('/') || (hazard ? '普通' : '-');
    const cas = item.casNumbers.join(' / ');
    const record = sheet.addRow([item.name, cas, row.spec, row.quantity, hazard ? '是' : '否', type]);
    record.height = Math.max(30, 20 * Math.ceil(item.name.length / 18),
      20 * Math.ceil(cas.length / 20), 20 * Math.ceil(row.spec.length / 10));
  }
  sheet.getRow(1).height = 33;
  sheet.eachRow((row, i) => {
    row.eachCell(cell => {
      cell.font = { name: 'Microsoft YaHei', size: 11, bold: i === 1, color: {argb: i === 1 ? 'FFFFFFFF' : 'FF252744'} };
      cell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
      cell.fill = {type: 'pattern', pattern: 'solid', fgColor: {argb: i === 1 ? 'FF5745B8' : i % 2 ? 'FFF3F4FC' : 'FFFFFFFF'}};
      cell.border = {bottom: {style:'thin', color:{argb:'FFE2E4F0'}}};
    });
  });
  return new Uint8Array(await book.xlsx.writeBuffer());
}

export async function downloadBatch(batchName, products, workbooks) {
  const zip = workbooks.length > 1;
  await Promise.all([loadLibrary('exceljs.js', 'ExcelJS'), zip && loadLibrary('fflate.js', 'fflate')]);
  const files = {};
  for (const {title, rows} of workbooks) {
    files[title + '.xlsx'] = await workbook(title, rows, products);
  }
  const filename = zip ? '库存.zip' : workbooks[0].title + '.xlsx';
  const bytes = zip ? window.fflate.zipSync(files, {level: 0}) : files[filename];
  const type = zip ? 'application/zip' : 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
  const url = URL.createObjectURL(new Blob([bytes], {type}));
  const link = document.createElement('a');
  link.href = url;
  link.download = batchName.replace(/[\\/:*?"<>|]/g, '_') + '-' + filename;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}
