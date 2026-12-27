## 變更摘要
簡述本次修改了什麼，以及對應的 Issue（如有）。

## 變更類型
- [ ] 錯誤修正
- [ ] 新功能
- [ ] 重構／效能改善
- [ ] 文件／設定

## 自查清單
- [ ] 已通過 `node .github/scripts/check-assets.mjs`（JS 語法、JSON、資源引用、金鑰掃描）
- [ ] 新增或更名檔案時，已同步更新 `sw.js` 的 `SHELL`（並視情況遞增 `CACHE` 版本）
- [ ] `js/config.js` 常數若變動，已確認與 Python V2 端一致
- [ ] 涉及閱卷引擎時，已執行 `tests/parity/index.html` 一致性比對
- [ ] 未提交任何 API Key、GAS Token 或學生個資
