---
name: dispatch
description: Use when handing work to another agent on this repo (Orca worker, Codex subagent, spawned reviewer) or choosing which model should do a task. Covers pre-dispatch fact checks, hand-back carry-over, worker lifecycle and model routing.
---

# 派工清单

派工是为了并行杂活，不是为了拆开同一件事。页面与样式从视觉稿、实现到自查由一个 agent 完成，不拆给多个 agent（见 `docs/agents/visual-review.md`）。

## 派工前

- 涉及店铺状态（商品数、集合、语言、市场、配送、菜单）先用 `npm run admin` 查，把结果原样贴进任务；不凭印象写前提。
- 引用的文件、截图、URL 先确认存在；给 worker 的路径用它所在工作区能打开的绝对路径。
- 同一 Issue 的下一次派工，附上一轮 worker 交回的「剩余 / 限制」原文，并说明这次如何处理。
- 任务写清：Issue 号、要交回什么、怎么算完成、哪些动作需要先问（运营数据写入、发布、真实交易）。

## 派工与收尾（Orca）

- `worker-start` 带 `--task-title "<issue>-<slug>"`；要改代码用 `--worktree issue:<n>` 或 `new-child`，`current` 只用于只读任务。
- 等结果用一次 `check --wait`，不按检查点反复 `check`。
- worker 交回后立刻读结果，然后 `worker-stop` / `worker-release`；不留挂着的进程。
- 用户只在协调者终端说话；worker 窗格的插话会混进派工文本。

## 会话

- 一个 Issue 一个会话一个工作区；跨天或换任务前用 `/handoff` 留交接。
- 上下文压缩后，先重新打开当前 Issue 和相关视觉稿，再继续。
- 工具输出不整份读入：截图按视口、日志 `tail`、大文件按段读。

## 模型分工

T3 Code 主线程是协调者，用 `delegate_task` 派工。协调、实现、评审用三家不同厂商的模型，互相补盲点；型号选各家当前的主力模型。

- **协调（Claude，T3 主线程）**：澄清需求、查店铺事实、写派工单、判断评审结论、向锦晨汇报。一行修复、配置调整自己做，不派工。
- **实现（Antigravity，Gemini）**：一件事从实现到自查交给同一个 worker，在独立 worktree 里做完。自查即 `npm run verify` 和 390 / 1440 预览，交回改动和「剩余 / 限制」。
- **对抗评审（Cursor，非 Claude、非 Gemini 的模型，如 GPT 或 Grok）**：只读，只报问题不改代码；实现者不兼任评审。按风险开：购物车、价格、购买流程、三语切换、跨多个模板的改动要评审，纯样式小改跳过。每轮评审新开任务，附派工单、diff 和上一轮结论。
- 评审意见由协调者判断：小问题自己修，大问题退回实现者。同一问题来回两轮不收敛，或要出视觉稿，换最强模型。
- 截图、抓数据、后台录入等琐碎工作用便宜模型。
- 强模型不做高频评审或截图巡检；琐碎任务不开高难度模型。

## 交回与验收

- **交回清单**：实现者交回须带 PR 链接 + head SHA、跑过的检查及结果、建过的临时资源（预览主题、分支、worktree）及清理状态、没验的地方。协调者逐项核对，缺项（尤其回合中途停住、只说「正在…」）直接让同一 worker 接着做，不自己补做。
- **合并与发布**：合并、发布等杂活也交给实现者；派工单原样附上锦晨当次的批准原话。发布前先看主题列表里最近一次发布是谁发了什么，回滚编号以发布当时为准；预检发现会覆盖线上后台改动时停下交回，不自行同步。
- **协调者独立验收**：不只听汇报，自己在线上或预览上复核关键结果（主题 ID、页面行为、跑一轮 `npm run patrol`）。
- **新增检查做反证**：新加的检查先在修复前旧版本上跑出报红，再在当前版本上跑全绿。临时主题用完即删，只删自己建的。
