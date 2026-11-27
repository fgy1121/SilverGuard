# SilverGuard V1.1.1 缺陷回归对照

日期：2026-11-27。本文件记录缺陷、实现与自动化证据的对应关系；真人试用、真机和人工内容签字不在此自动补填。

| 缺陷 | 修复结果 | 主要回归证据 |
|---|---|---|
| P0-01 静态 ZIP 跨平台路径 | ZIP 条目统一 UTF-8 与 `/` 路径；校验并拒绝绝对路径、盘符、反斜杠、空段、`.`、`..` 和重复名；全新目录实际解压后逐文件 SHA-256 比对，并检查 `index.html` 引用资源 | `scripts/package-release.mjs`；`*-package-verification.json`；`tests/extracted/package.spec.ts` |
| P0-02 推荐循环 | 当前错误清除当前有效证据；不同情景的独立正确完成恢复 `multi_scenario`；推荐优先待复习技能和无证据情景 | `src/core/review/review.test.ts` 七技能连续完成与 S01→S07→S01 循环 |
| P0-03 损坏活动记录 | 损坏原记录保留并隔离；事务清除失效活动指针；允许保留历史开始新练习 | `src/db/repository.test.ts`；`V111 corrupt active record...` |
| P0-04 历史语义验证 | 按 `scenarioSnapshot` 与事件序列重放完整合法路径，覆盖多决策、重试和反馈到安全动作的隐式迁移；旧快照记录保留但不作为独立证据 | `src/db/schema.ts`；`src/db/repository.test.ts` |
| P0-05 状态版本与并发 | `revision` 与 `stateVersion` 分离；竞争校验活动 ID、节点和版本；区分无效、存储失败与冲突；重载代次防止旧响应覆盖；通知失败不回滚已提交事务 | `src/core/training/engine.test.ts`；`src/db/repository.test.ts`；双标签页 E2E |
| P0-06 直达路由与重启 | 无活动时直达可开始；有活动时提供继续、确认换练、返回；`new=1` 区分重新开始；只确认一次；版本不匹配可恢复 | `src/pages/PracticePage.tsx`；`src/components/ScenarioLink.tsx`；`V111 direct restart...`、`V111 switching scenarios...`、`U10...` |
| P0-07 语音降级 | 只使用确认的中文语音，优先本地音色；查询异常、无中文语音和不支持均保留文字路径；共享单一朗读所有者并处理暂停、继续、停止和卸载 | `src/features/speech/useSpeech.test.tsx`；`V111 speech query failure...`；`E10 unsupported speech...` |
| P1-01 安全动作模拟器 | 由当前节点驱动步骤；有序/无序文案一致；会话存储恢复部分进度；状态化模拟有接通、结束共享和停止共享提示 | `src/components/SafeActionSimulator.test.tsx`；`V111 simulator restores...`、`V111 contact and screen-share...` |
| P1-02 内容与成长页 | 保留 9 个情景；保护性答案位置 3/3/3；暂停与求助按安全行为处理；S08 增加第二步；成长页优先待复习和未练习技能并给出原因与入口；家庭统计隔离 | `src/content/safety.test.ts`；`src/content/scenarios.ts`；`src/pages/ReviewPage.tsx`；P1 E2E |

## 来源与号码语义

11 个官方来源已逐一复核，R11 已替换为最高检 HTTPS 权威页面。110 用于报警，96110 用于预警劝阻、咨询和举报；页面不提供 `tel:` 链接，也不模拟官方来电。详见 `docs/CONTENT_REVIEW.md` 与最终证据包中的 `source-recheck.md`。

## 验收边界

- Playwright WebKit 是桌面浏览器模拟，不是 iPhone 或 Android 真机。
- axe 自动扫描不等于完整无障碍认证。
- 没有真人试用、学习收益、满意度或人工签字结果。
- 单 JS chunk 超过 500 KiB 的构建提示属于已知非阻断限制，未通过无关重构掩盖。
