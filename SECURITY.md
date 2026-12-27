# 安全性政策

感謝你協助讓星塵迷宮 (Stardust Labyrinth)更安全。

## 支援的版本

本專案沒有發佈版本號，安全性修正只會套用在 `main` 分支的最新版本，以及由 `main` 分支部署的 [GitHub Pages 線上版](https://scorpio-meow.github.io/Stardust-Labyrinth/)。

| 版本 | 是否支援 |
| :--- | :---: |
| `main` 分支的最新版本 | 是 |
| 舊的 commit 或自行修改的分支 | 否 |

## 回報安全性漏洞

> [!CAUTION]
> 請**不要**透過公開的 Issue、Pull Request 或討論回報安全性漏洞，以免在修正前被他人利用。

請使用 GitHub 的私密漏洞回報功能：

1. 前往本專案的 [私密漏洞回報頁面](https://github.com/Scorpio-meow/Stardust-Labyrinth/security/advisories/new)。
2. 填寫漏洞說明後送出，內容只有你與維護者看得到。

回報時請盡量提供：

- 漏洞類型與可能造成的影響
- 受影響的檔案路徑或功能
- 重現步驟或概念驗證（PoC）
- 你的執行環境（作業系統、瀏覽器或 Python 版本）
- 建議的修正方式（如有）

## 處理流程

1. 維護者確認收到回報後，會評估問題並與你聯繫，必要時請你補充資訊。
2. 確認為漏洞後，會在私密的 Security Advisory 中進行修正，修正釋出後才公開說明細節。
3. 如果你願意，公告中會列名感謝你的回報。

本專案由個人利用業餘時間維護，無法保證回覆時間，但每一份回報都會被認真看待。

## 範圍

本專案有兩個版本：

- **終端機版**：在本機執行的 Python 遊戲，只使用標準函式庫，沒有網路功能，也不會讀寫任何檔案；唯一的外部輸入是玩家輸入的指令。
- **網頁版**：純靜態網頁，沒有後端、帳號或第三方程式碼。紀錄與設定只存在瀏覽器的 `localStorage`；唯一的外部請求是向 Google Fonts 下載字型。

由於攻擊面很小，大部分問題請直接使用[錯誤回報 Issue](https://github.com/Scorpio-meow/Stardust-Labyrinth/issues/new?template=bug_report.yml) 公開回報即可；只有在你認為問題可能被他人惡意利用時，才需要使用上方的私密回報。

**不屬於回報範圍：**

- 遊戲難度、幽靈追擊策略等玩法問題（請使用功能建議 Issue）
- 自行修改 `RAW_MAP` 或原始碼後造成的影響
- Python 或瀏覽器本身的漏洞
