# ReagentLedger · 试剂台账

面向教学和科研实验室的中文化学品库存登记工具。在浏览器里查目录、登记试剂、管理批次，并把库存导出为 Excel。

## 功能

- 按名称、别名、拼音、拼音首字母或 CAS 号检索目录，也可登记自定义试剂。
- 按批次管理规格和数量。相同化学品的等量规格自动合并，例如 1 L 与 1000 mL。
- 按名称、CAS 号、规格或分类筛选库存，并查看最近 500 条操作记录。
- 每批导出一个 ZIP，内含普通、易制毒、易制爆、危化品、全部五份 Excel 工作簿。目录分类可以重叠。

## 运行

**Windows** 上安装 Node.js LTS，解压或克隆仓库后双击 `start.bat`。首次运行如需安装静态服务器，npm 会将 `live-server` 安装到当前用户的缓存目录。

**使用 Python** 也可以在仓库根目录启动静态服务器。

```sh
python -m http.server 8238 --bind 127.0.0.1
```

打开 [http://127.0.0.1:8238/](http://127.0.0.1:8238/)。应用通过 HTTP 加载 JavaScript 模块和目录文件。

库存、批次和日志保存在当前浏览器的本地存储中。没有账号、后端或跨设备同步。旧版 ChemLog 用户可用原来的浏览器和 `http://127.0.0.1:8238/` 地址继续读取库存。清除浏览器站点数据会清除台账，建议定期导出留档。Excel 导出文件目前仅供查看和留档。

## 目录数据

[`outputs/`](outputs/) 存放从项目所用目录原件转录的 UTF-8 JSON，字段见 [`outputs/types.ts`](outputs/types.ts)。

| 文件 | 目录 | 条目 |
| --- | --- | ---: |
| `drugPrecursors.json` | 易制毒化学品目录 | 49 |
| `explosivePrecursors.json` | 易制爆危险化学品名录 | 91 |
| `hazardousChemicals.json` | 危险化学品目录 | 3002 |

内置目录为随项目发布的数据快照，供库存登记时检索。进行正式分类或合规申报时，请核对主管部门现行目录。

## 许可

项目保留原有的 [CC BY-SA 4.0 许可](LICENSE)。第三方库、图标和字体沿用各自的许可，详见 [`vendor/LICENSES.txt`](vendor/LICENSES.txt)、[Outfit OFL](vendor/Outfit-OFL.txt) 和 [Noto Serif SC OFL](vendor/NotoSerifSC-OFL.txt)。
