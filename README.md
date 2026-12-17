# ReagentLedger · 试剂台账

面向教学和科研实验室的中文化学品库存登记工具。在浏览器里查目录、登记试剂、管理批次，并把库存导出为 Excel。

[在线使用 ReagentLedger](https://snowmangao.github.io/Chem-Reagent-Ledger/) · [下载 Windows ZIP](https://github.com/SnowmanGao/Chem-Reagent-Ledger/releases/latest)

![库存登记页面的演示批次，左上角显示乙酸乙酯的 Hylwa Tooltip](docs/screenshot.png)

## 功能

- 按名称、别名、拼音、拼音首字母或 CAS 号检索目录，也可登记自定义试剂。
- 按批次管理规格和数量。相同化学品的等量规格自动合并，例如 1 L 与 1000 mL。
- 按名称、CAS 号、规格或分类筛选库存，并查看最近 500 条操作记录。
- 用 Hylwa 信息卡查看条目详情。电脑上将鼠标移到条目上，手机上轻点库存里的药品名称、批次管理里的批次名称或日志标签。
- 可勾选普通化学品、易制毒、易制爆、危化品、总表五类 Excel 工作簿，默认全选。选一份直接下载 Excel，选多份下载 ZIP。每份表格都含 CAS 号列，目录分类可以重叠。

## 运行

**Windows** 上解压 ZIP 后双击 `启动程序.bat`。如果电脑缺少 Node.js 或 npm，启动程序会打开 Node.js 官方下载页。安装 LTS 版后再双击启动程序。首次运行如需安装静态服务器，npm 会将 `live-server` 安装到当前用户的缓存目录。

**使用 Python** 也可以在仓库根目录启动静态服务器。

```sh
python -m http.server 8238 --bind 127.0.0.1 --directory src
```

打开 [http://127.0.0.1:8238/](http://127.0.0.1:8238/)。应用通过 HTTP 加载 JavaScript 模块和目录文件。

库存、批次和日志保存在当前浏览器的本地存储中。在线版与本地地址各自保存台账。旧版 ChemLog 用户可用原来的浏览器和 `http://127.0.0.1:8238/` 地址继续读取库存。清除浏览器站点数据会清除相应台账，建议定期导出留档。Excel 导出文件目前仅供查看和留档。

## 项目结构

- [`src/`](src/) 包含网页入口，以及脚本、样式、插图、目录数据和随站点发布的第三方依赖。
- [`docs/`](docs/) 存放文档截图。截图中的库存为演示数据。
- [`启动程序.bat`](启动程序.bat) 从 `src/` 启动本地站点。GitHub Pages 也直接发布该目录。

## 目录数据

[`src/data/`](src/data/) 存放从项目所用目录原件转录的 UTF-8 JSON，字段见 [`src/data/types.ts`](src/data/types.ts)。

| 文件 | 目录 | 条目 |
| --- | --- | ---: |
| `drugPrecursors.json` | 易制毒化学品目录 | 49 |
| `explosivePrecursors.json` | 易制爆危险化学品名录 | 91 |
| `hazardousChemicals.json` | 危险化学品目录 | 3002 |

内置目录为随项目发布的数据快照，供库存登记时检索。进行正式分类或合规申报时，请核对主管部门现行目录。

## 许可

项目保留原有的 [CC BY-SA 4.0 许可](LICENSE)。第三方库、图标和字体沿用各自的许可，详见 [`src/vendor/LICENSES.txt`](src/vendor/LICENSES.txt)、[Outfit OFL](src/vendor/Outfit-OFL.txt) 和 [Noto Serif SC OFL](src/vendor/NotoSerifSC-OFL.txt)。
