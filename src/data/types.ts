/** 化学品基础信息 */
export interface ChemicalEntry {
  name: string; // 原始品名
  aliases: string[]; // 别名
  casNumbers: string[]; // CAS 登记号
  remarks: string; // 备注
}

/** 易制毒化学品 */
export interface DrugPrecursorEntry extends ChemicalEntry {
  category: 1 | 2 | 3; // 易制毒类别
  isPharmaceutical: boolean; // 是否属于药品类易制毒化学品
}

/** 易制爆危险化学品 */
export type ExplosivePrecursorEntry = ChemicalEntry;

/** 危险化学品 */
export type HazardousChemicalEntry = ChemicalEntry;
