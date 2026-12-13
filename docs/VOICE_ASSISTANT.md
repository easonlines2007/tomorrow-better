# 语音助手与语音笔记

这个分支包含"Demà, millor"的全部语音功能：语音笔记、帮患者预填每日记录的语音助手、逐题语音提问、个人词典，以及可选的手机端 AI 模型。**全部免费**：不调用任何付费 API，没有服务器，也不需要密钥。

> 代码与测试为 AI 生成的赛前练习代码，数据全部是合成的。

## 功能一览

| 功能 | 做什么 | 主要文件 |
|---|---|---|
| 语音笔记 | 在每日记录里录一段语音，只保存在本机（IndexedDB），就诊摘要里列出有笔记的日期 | `src/diary/VoiceNotes.jsx`、`src/diary/voiceNotes.js` |
| 一次说完 | 患者把今天的感受一口气说完，助手预填症状、疲劳、睡眠、压力、活动 | `src/assistant/VoiceAssistant.jsx`、`localReader.js`、`suggestions.js` |
| 逐题提问 | 助手用语音读出每个问题，听回答（数字或词语），听懂后自动填写并问下一题 | `src/assistant/interview.js`、`speech.js` |
| 个人词典 | 患者保存前改掉的答案，助手会记住这个说法，下次直接理解 | `src/assistant/phrasebook.js`、`phrasebookStore.js` |
| 手机端 AI 模型（可选） | 支持 WebGPU 的手机可以下载一个小模型（Qwen2.5-1.5B，约 1 GB），在本机补充规则没读懂的回答 | `src/assistant/localModel.js`、`modelWorker.js` |

支持的语言：加泰罗尼亚语（ca-ES）、西班牙语（es-ES）、英语（en-GB）、中文（zh-CN）。

## 工作原理

1. **语音转文字**：浏览器自带的 Web Speech API（`SpeechRecognition`）。安卓 Chrome 的识别会经过 Google 的服务，这一点在权限页写明了。
2. **读出问题**：浏览器自带的语音合成（`speechSynthesis`），用的是手机系统里装好的声音。
3. **读懂文字**：`localReader.js` 里每种语言一张规则表（关键词加否定判断，比如"没有感觉到很大的压力"算压力低），全部在本机运行。
4. **合并建议**：`suggestions.js` 把规则、个人词典和可选模型的结果合并，个人词典优先，模型只补空着的题。
5. **患者确认**：预填的答案会标上"Proposta de l’assistent"和引用的原话，患者可以修改，最后必须自己点"Desa el registre"才保存。

### 逐题提问的刻度

问题沿用表单自己的刻度，不做换算：

- 疲劳：0 到 4
- 睡眠、压力、活动：三档（低／中／高），也可以说 1、2、3
- 症状：说名称（疲劳、疼痛、发麻、僵硬、其他），或者"没有"
- 说"跳过"或"不知道"可以跳过这一题

**判断回答结束**：听到能识别的答案后约 0.7 秒没有新的话，就进入下一题。说了听不懂的话，停顿 1.5 秒后重问一次。完全没说话，10 秒后重问。患者也可以点"He respost"手动进入下一题。

## 隐私与同意

- 助手要先在"Permisos"页打开"Assistent de veu"才能使用（同意用途 `assistant`）。
- 识别出的文字、个人词典都只存在本机。撤回同意时，个人词典会一起删除。
- 模型文件第一次使用时下载，之后由 service worker 缓存在本机，可以在助手里删除。
- 日志里不写任何健康内容。

## 试用

```powershell
npm install
npm test
npm run build
npm run preview
```

1. 打开 `http://localhost:4173/?prova=1#registre`，点"Activa el diari i comença"。
2. 进入 `#permisos`，打开"Assistent de veu"。
3. 回到 `#registre`，选语言，点"Fes-me les preguntes una a una"（逐题提问）或"O explica-ho tot de cop"（一次说完）。

麦克风只在 HTTPS 或 localhost 下可用。用手机测试时需要 HTTPS 链接，比如 Cloudflare 的临时链接。

## 测试

- `tests/localReader.test.js`：四种语言的规则和否定
- `tests/interview.test.js`：逐题提问的回答识别
- `tests/speech.test.js`：转写拼接，以及自动判断回答结束
- `tests/phrasebook.test.js`：个人词典的学习、同意和删除
- `tests/localModel.test.js`：模型输出校验（证据必须是患者真的说过的话）
- `tests/voiceNotes.test.js`：语音笔记的保存和摘要

## 已知限制

- 真实手机上只测过安卓 Chrome，iOS 没有测。
- 加泰罗尼亚语的语音合成声音取决于手机，有的手机没有，问题仍会显示在屏幕上。
- 手机端 AI 模型的下载和推理没有在真机上测过。

## 全应用语音操作（voice-control 分支）

每个页面右下角有一个圆形麦克风按钮。点一下就进入**连续模式**：说一句短指令，助手执行并用语音回答，然后自动继续听下一句，直到患者说"结束"（Acaba / Termina / End）或再点一下按钮。

- 没说话时会安静地继续听，不会提示。
- 开始逐题提问或录语音笔记时，语音操作先让出麦克风，任务结束后自动继续听。
- 切到别的应用或关屏幕时会停止听。
- 如果语音识别连续 5 次立刻失败（比如断网），会提示并停止，避免空转。

| 患者说（举例） | 助手做 |
|---|---|
| "打开历史记录" / "Obre l’historial" / "Open the history" | 跳到对应页面：首页、记录、历史、预测、账本、就诊摘要、研究、权限 |
| "读一下" / "Llegeix la pàgina" | 读出当前页面的文字 |
| "读一下预测"、"明天会很累吗" | 读出疲劳预测 |
| "这周记了几天" | 读出本周记录天数 |
| "开始记录" / "Comença el registre" | 打开记录页，开始逐题提问 |
| "录一段语音笔记" | 打开记录页，开始录语音笔记（说完手动点"Atura i desa"） |
| "返回"、"往下"、"往上" | 返回上一页、滚动页面 |
| "停" / "Atura" | 停止朗读，继续听 |
| "结束"、"退出" / "Acaba" / "Termina" / "End" | 不再听，退出语音操作 |
| "你能做什么" / "Ajuda" | 读出能说的指令 |

- **安全边界**：语音只能打开页面、朗读、开始任务。修改权限、删除资料、分享数据、保存记录都必须手动点。
- **同意**：和语音助手共用"Assistent de veu"这项同意；没有打开时，按钮会提示去权限页开启。
- **语言**：四种语言，与记录页的语音助手共用一个设置，保存在本机。页面内容是加泰罗尼亚语，所以朗读页面时用加泰罗尼亚语的声音。
- **开关**：`src/voice/config.js` 里把 `VOICE_CONTROL_ENABLED` 改成 `false` 就整体关闭；地址加 `?veu=0` 只在这次访问中隐藏。
- **代码**：指令识别是纯函数 `src/voice/commands.js`（测试 `tests/voiceCommands.test.js`）；按钮和执行在 `src/voice/VoiceControl.jsx`；`src/voice/voiceActions.js` 让指令在目标页面打开后再启动任务，并保存共用的语言设置。
