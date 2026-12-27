# 貢獻指南

感謝你願意花時間改進星塵迷宮 (Stardust Labyrinth)！本文件說明回報問題、提出建議與提交程式碼的流程。

參與本專案即表示你同意遵守[行為準則](./CODE_OF_CONDUCT.md)。

## 目錄

- [回報問題](#回報問題)
- [提出功能建議](#提出功能建議)
- [開發環境](#開發環境)
- [提交 Pull Request](#提交-pull-request)
- [Commit 訊息規範](#commit-訊息規範)
- [程式碼風格](#程式碼風格)
- [測試](#測試)
- [無障礙](#無障礙)
- [授權](#授權)

## 回報問題

- 回報前請先搜尋[現有 Issue](https://github.com/Scorpio-meow/Stardust-Labyrinth/issues)，避免重複。
- 請使用對應的 Issue 範本：**錯誤回報**、**功能建議**或**無障礙問題回報**，並盡量填寫重現步驟與執行環境。
- 安全性漏洞請**不要**公開回報，請依照[安全性政策](./SECURITY.md)私下回報。

## 提出功能建議

- 請先說明想解決的問題與使用情境，再提出你建議的做法。
- 較大的改動請先開 Issue 討論，確認方向後再動手，避免白費功夫。

## 開發環境

終端機版需要 Python 3.7 以上版本（使用 `dataclasses`），網頁版的測試需要 [Bun](https://bun.sh)。兩者都不需要安裝任何套件；網頁版的啟動方式請見 [README](./README.md#快速開始)。

```bash
git clone https://github.com/<你的帳號>/Stardust-Labyrinth.git
cd Stardust-Labyrinth
python "Stardust Labyrinth.py"
```

## 提交 Pull Request

1. Fork 本專案，並從 `main` 建立新分支，建議命名為 `feat/簡短描述`、`fix/簡短描述` 或 `docs/簡短描述`。
2. 完成修改後，依照下方[測試](#測試)章節自行驗證。
3. 依照[Commit 訊息規範](#commit-訊息規範)撰寫 commit 訊息。
4. 推送分支並建立 Pull Request，完整填寫 PR 範本中的檢查清單。
5. 一個 PR 只處理一件事；不相關的修改請拆成多個 PR，方便審查。

維護者審查時可能會請你調整內容，這是正常的協作過程，感謝你的耐心。

## Commit 訊息規範

本專案採用 [Conventional Commits](https://www.conventionalcommits.org/zh-hant/v1.0.0/) 格式：

```text
<type>(<scope>): <描述>
```

| type | 用途 |
| :--- | :--- |
| `feat` | 新增功能 |
| `fix` | 修正錯誤 |
| `docs` | 只修改文件 |
| `style` | 不影響邏輯的格式調整 |
| `refactor` | 不改變行為的重構 |
| `perf` | 效能改善 |
| `test` | 新增或修改測試 |
| `chore` | 其他雜項（例如設定檔） |

`<scope>` 可省略，描述請用中文或英文簡潔說明「做了什麼」，例如：

```text
feat: 新增第二張迷宮地圖
```

## 程式碼風格

- 終端機版遵循 [PEP 8](https://peps.python.org/pep-0008/)，只使用 Python 標準函式庫。
- 網頁版使用原生 ES Modules，不加入建置步驟或外部框架；`src/core/` 只放規則邏輯，不存取畫面。
- 修改網頁版的規則、迷宮產生方式或 `difficulty.js` 後，請依照 README 的「用模擬玩家控制難度」重新篩選種子，並更新 `test/generator.test.js` 裡固定的地圖指紋。
- 修改終端機版地圖時，請遵守 README 的「自訂地圖」：邊界以 `#` 包圍、只有一個 `@` 與一個 `G`、至少一個 `*`。
- 新增符號、幽靈、道具或遊戲規則時，請同步更新 README 對應的表格。
- 終端機版的遊戲資訊都以純文字輸出，不使用顏色或 ANSI 控制碼；網頁版的關鍵狀態不能只靠顏色傳達，並要有對應的文字播報。

## 測試

送出 PR 前請先執行全部自動化測試：

```bash
bun test
```

```bash
python -B -m unittest discover -s test
```

修改終端機版時，再手動確認：

- [ ] 收集全部星塵後會顯示勝利訊息
- [ ] 被幽靈碰到時會顯示失敗訊息
- [ ] 撞到牆壁時玩家位置不變
- [ ] 輸入 `w` / `a` / `s` / `d` / `q` 以外的字元會顯示提示，且幽靈不會移動
- [ ] 輸入 `q` 可以正常離開
- [ ] 如果修改了 `RAW_MAP`，確認地圖符合「自訂地圖」的條件且可以通關

## 無障礙

新功能請一併考量[無障礙聲明](./ACCESSIBILITY.md)中的承諾，例如不只靠顏色或符號位置傳達關鍵狀態、重要事件要有文字說明、保持回合制而不加入時間限制。

## 授權

提交貢獻即表示你同意你的貢獻以本專案的 [MIT License](./LICENSE) 授權釋出。
