# SilverGuard 部署状态

更新日期：2026-11-27。应用版本：1.1.0。发布标签：v1.1.0。

## 当前状态

未公网部署。当前会话中 Qoder Sites MCP 连接器不可用，且未找到可用的 Qoder Sites 或 Qoder 部署 CLI；因此没有创建站点、上传产物或获得正式链接。不得将本地预览地址当作公网地址。

## 已完成的发布前准备

- 正式提交与标签：`v1.1.0`；最终提交哈希以 `git rev-parse v1.1.0^{}` 为准。
- 干净构建：`dirty: false`，应用版本 `1.1.0`，内容版本 `2026-11-27.2`，存储结构版本 `2`。
- 最终构建 ID、提交哈希与时间：见 static 包根目录 `build-info.json`。
- 静态产物：`silverguard/dist/`，包根含 `index.html`、`build-info.json` 与 `SHA256SUMS.txt`。
- 本地生产预览：`http://127.0.0.1:4173`，仅限本机，不是公网部署。

## 实际尝试记录

1. `mcp_list` 查询 Sites 发布工具，返回 0 个可用工具。
2. 再次按 `site publish deploy hosting` 查询，未返回 Qoder Sites 工具。
3. 检查 `qoder`、`qoder-cn`、`qoder-sites` 命令，均未找到。
4. 未使用其他第三方托管，未上传任何源码、日志或用户数据。

## 恢复部署后的验收清单

- [ ] 使用同一份 `dist/` 产物部署，不重新生成不同 buildId 的包。
- [ ] 公网无痕打开首页，确认 SilverGuard 身份与版本。
- [ ] 完成至少一个情景的保护性与纠错路径。
- [ ] 验证安全动作、学习成长、家庭陪练、行动卡、真实求助和设置删除。
- [ ] 核对公网 `build-info.json` 的 buildId 与本地正式包一致。
- [ ] 检查平台是否注入第三方资源，并记录实际结果。
- [ ] 将正式链接、部署时间和验证证据补充到本文件与 `FINAL_ACCEPTANCE.md`。
