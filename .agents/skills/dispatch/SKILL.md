---
name: dispatch
description: Use when handing work to another agent on this repo (T3 Code delegate_task, cross-model reviewer, subagent) or choosing which model should do a task. Covers pre-dispatch fact checks, hand-back carry-over, delegate lifecycle and model routing.
---

# 派工清单

派工是为了并行独立工作或交叉评审，不是为了拆开同一件事。页面与样式从视觉稿、实现到自查由一个 agent 完成，不拆给多个 agent（见 `docs/agents/visual-review.md`）。

## 派工前

- 涉及店铺状态（商品数、集合、语言、市场、配送、菜单）先用 `npm run admin` 查，把结果原样贴进任务；不凭印象写前提。
- 引用的文件、截图、URL 先确认存在；给 worker 的路径用它所在工作区能打开的绝对路径。
- 同一任务/Issue 的下一次派工，附上一轮交回的「剩余 / 限制」原文，并说明这次如何处理。
- 任务写清：目标与 Issue/PR 号（如有）、要交回什么、怎么算完成、哪些动作需要先问（运营数据写入、发布、真实交易，详见 `SECURITY.md`）。

## 派工与收尾（T3 Code）

- 跨厂商模型、特定推理选项或独立工作区用 `delegate_task`；只读评审用 `isolation: "shared"`，独立改代码用 `isolation: "worktree"`。
- 遵循 `delegate_task` 返回的 `next` 指示等待唤醒，不轮询 `task_status` 或用 `sleep` 干等。
- 需要取消冗余或已替代的子任务时调用 `task_cancel`，不留挂着的后台任务。
- 独立评审完成后，**必须把最终评审结论（模型、范围、发现与处理结果）记一行到对应 PR 正文或评论**，避免换会话后无法追溯。

## 会话

- 一个任务一个工作区；跨天或换任务前留清楚交接。
- 上下文压缩后，先重新打开当前 Issue / PR 和相关视觉稿，再继续。
- 工具输出不整份读入：截图按视口、日志 `tail`、大文件按段读。

## 模型分工

T3 Code 主线程负责协调或直接实现，需要跨视角把关时用 `delegate_task` 派给**另一家厂商的主力模型**互相补盲点（实现者不兼任同一改动的最终评审）。

- **协调与主实现（当前主线程，Claude / Gemini 等主力模型）**：澄清需求、查店铺事实、小改动与配置调整直接完成；大改动从实现到自查（`npm run verify` + 390 / 1440 预览）在独立分支/worktree 里做完。
- **跨模型独立评审（另一家厂商主力模型，如 Gemini 实现则派 Claude Opus 评审，Claude 实现则派 Gemini 或 Cursor 其他厂商模型评审）**：只读，只报问题不改代码。按风险开：购物车、价格、购买流程、安全/权限、三语切换、跨多个模板的改动要评审，纯样式小改跳过。每轮评审新开 `delegate_task`（附派工单、diff 与上一轮结论），不复用旧评审线程。
- 评审意见由主线程判断：小问题直接修并重跑验证，大问题回炉重做。同一问题来回两轮不收敛时换更强推理档位或请锦晨拍板。
- 截图、抓数据、后台录入等琐碎工作用轻量模型；强模型不做高频琐碎巡检。
