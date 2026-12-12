# Demà, millor

[在线体验 · Live demo](https://tomorrow-better.vercel.app/) · [中文](#中文) · [English](#english) · [本地运行 · Quick start](#quick-start)

## 中文

**Demà, millor** 是我们为这次 Hackathon 开发的移动端健康日记，帮助多发性硬化症患者记录今天的感受、安排明天的活动，也让家人了解照护带来的时间和经济成本。

- **今日记录**　用语音或点选记录疲劳、压力和症状，回顾近期变化，生成就诊摘要。
- **疲劳预测**　结合日常记录和 Open-Meteo 天气数据，估计明晚的疲劳程度，查看主要影响因素。
- **家庭开支**　追踪照护时间、家庭垫付和补助到账，了解实际自付金额。

| 今日记录 | 疲劳预测 | 家庭开支 |
| :---: | :---: | :---: |
| ![语音助手与每日评分](docs/screenshots/zh-registre.png) | ![明晚疲劳估计与主要影响因素](docs/screenshots/zh-previsio.png) | ![家庭垫付、照护时间与报销](docs/screenshots/zh-comptes.png) |

打开演示后，点击左上角切换语言，选择 **体验 Marc 的演示**。演示数据为模拟数据，预测未经临床验证。

### 技术实现

- **本地存储**　React + Vite 构建前端。[日记模块](src/diary/diaryStore.js)按档案和马德里当地日期将记录写入 IndexedDB。同日修改会追加版本，预测读取当天最新版本。[存储层](src/storageCrypto.js)用 AES-256-GCM 加密记录内容，保留索引字段供查询。
- **疲劳估计**　[岭回归模型](src/prediction/fatiguePredict.js)在浏览器内根据疲劳、压力、睡眠时长、静息心率、步数和腕温变化计算 1–10 分的基础估计。缺少输入时会提示补填。缺少天气数据时仍可计算基础分。页面按贡献绝对值展示影响最大的两项。
- **个体校准**　[校准模块](src/prediction/personal.js)回看最近 90 天，将历史预测与次日记录配对。至少有 7 对有效数据后，系统才会修正持续偏高或偏低的估计，修正幅度最多为 1 分。

## English

**Demà, millor** is a mobile-first health diary we built for this hackathon. It helps people with multiple sclerosis track how they feel today and plan for tomorrow. Families can also see how much time and money goes into care.

- **Daily check-in** — Log fatigue, stress and symptoms by voice or tap, review trends and prepare a visit summary.
- **Fatigue forecast** — Combine diary entries with Open-Meteo weather data to estimate tomorrow evening’s fatigue and see what influenced the estimate.
- **Family expenses** — Track care hours, upfront payments and reimbursements to see what the family pays out of pocket.

| Daily check-in | Fatigue forecast | Family expenses |
| :---: | :---: | :---: |
| ![Voice assistant and daily ratings](docs/screenshots/en-registre.png) | ![Evening fatigue estimate and factors](docs/screenshots/en-previsio.png) | ![Care hours, payments and reimbursements](docs/screenshots/en-comptes.png) |

Use the top-left language menu, then select **Explore Marc’s demo**. The demo uses synthetic data. The forecast has not been clinically validated.

### How it works

- **Local storage** — The React app is built with Vite. The [diary store](src/diary/diaryStore.js) keys IndexedDB entries by profile and Madrid calendar date. Edits append revisions, and forecasts use the latest revision for today. The [storage layer](src/storageCrypto.js) encrypts record contents with AES-256-GCM and keeps index fields readable for queries.
- **Fatigue estimate** — A [ridge regression model](src/prediction/fatiguePredict.js) runs in the browser. It uses fatigue, stress, sleep duration, resting heart rate, step count and wrist temperature change to estimate a score from 1 to 10. The app flags missing inputs and can compute the base score without weather data. It highlights the two largest contributions by absolute value.
- **Personal calibration** — The [calibration module](src/prediction/personal.js) pairs past forecasts with next-day entries over a 90-day window. With at least seven valid pairs, it corrects for systematic overestimation or underestimation by up to one point.

## Quick start

本地运行建议使用 Node.js 24 和 npm。 · Use Node.js 24 and npm. Run from the repository root.

```sh
npm ci
npm run dev
```

打开终端显示的地址，通常是 [localhost:5173](http://localhost:5173/)。在另一个终端运行以下命令。
Open the URL printed by Vite, then run these checks in a second terminal.

| 命令 · Command | 用途 · Purpose |
| --- | --- |
| `npm test` | 运行 Node.js 测试 · Run the Node.js test suite |
| `npm run build` | 构建生产版本到 `dist/` · Build production assets in `dist/` |
| `npm run backtest` | 用[合成样本](tests/fixtures/syntheticSix.csv)回测六项基础模型 · Evaluate the six-input base model on synthetic data |

**回测结果**　5,340 条合成样本中，基础模型的平均绝对误差为 **1.00 分**，直接用今天的疲劳分数预测明天为 **1.14 分**。该回测不包含天气和个体校准，不能据此推断临床表现。

**Backtest results** — Across 5,340 synthetic cases, mean absolute error was **1.00 point** for the base model and **1.14 points** for a baseline that repeats today’s fatigue score. This comparison excludes weather and personal calibration and does not establish clinical performance.

*AI 辅助开发的原型 · Prototype developed with AI assistance.*
