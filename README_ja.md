# Poron Language Support for VS Code

Poron (`.pn`) 用の VS Code 拡張です。TextMate によるシンタックスハイライトと、stdio 上で LSP (Language Server Protocol) を喋る Node.js 製 Language Server を同梱しています。

## インストール

VS Code Marketplace からインストールできます: [Poron Language Support by Apolloron](https://marketplace.visualstudio.com/items?itemName=apolloron.vscode-poron)

VSCodium など Open VSX 対応エディタの場合はこちら: [Open VSX](https://open-vsx.org/extension/apolloron/vscode-poron)

```
code --install-extension apolloron.vscode-poron
```

## 機能

- `.pn` ファイルの言語認識
- C ライクな Poron 構文のシンタックスハイライト
- 診断（`poron` 実行ファイルが使える場合は `poron --check` による実パーサーの診断で、`#include` 先のエラーも含む。使えない場合は未終了文字列・コメント、括弧不整合、宣言・制御構文のエラー、`function` / `class` / `struct` の誤用などの組み込み構文診断）
- 補完
  - キーワード、型、組み込み定数
  - グローバル組み込み関数
  - `DateTime()` などのコンストラクタ
  - `JSON.*`、`Math.*`、`Tensor.*`、`NN.*`、`Np.*`、`Optim.*` などの名前空間メソッド
  - ファイル内と `#include` 先で定義された関数・変数・enum
- ホバー（型・キーワード・組み込み関数・ユーザー定義シンボル）
- 定義ジャンプ（`#include` 先のファイルも対象）
- 参照検索（`#include` 先のファイルも対象）
- ドキュメントシンボル（アウトライン）
- スニペット

外部 npm 依存はありません。VS Code 付属の Node/Electron 上で動作します。

## ディレクトリ

```text
client/extension.js          VS Code 側の拡張エントリと最小 LSP クライアント
server/poron_lsp.js          Language Server 本体（JSON-RPC over stdio）
syntaxes/poron.tmLanguage.json
language-configuration.json
snippets/poron.json
test/smoke-test.js
```

## 開発・確認

```bash
npm test
```

または:

```bash
npm run check
```

## VS Code で試す

### 方法 1: 拡張開発ホスト

1. VS Code でこの拡張ディレクトリを開く
2. `F5` または「Run Extension」を実行する
3. 起動した Extension Development Host で `.pn` ファイルを開く

### 方法 2: VSIX をインストール

VSIX が生成済みなら、次でインストールできます。

```bash
code --install-extension vscode-poron-0.1.4.vsix
```

VSIX を作り直す場合は、次を実行してください（`@vscode/vsce` を一時的に利用します）。

```bash
npx --yes @vscode/vsce@3.2.1 package
```

## 設定

`settings.json` で次の設定を変更できます。

```json
{
  "poron.server.path": "",
  "poron.trace.server": "off",
  "poron.executable.path": "",
  "poron.maxNumberOfProblems": 100
}
```

- `poron.server.path`: 独自の `poron_lsp.js` を使う場合のパス
- `poron.trace.server`: `off` / `messages` / `verbose`
- `poron.executable.path`: 診断に使う `poron` 実行ファイルのパス
  （`poron --check` を実行）。空の場合は PATH 上の `poron` を探し、
  実行できない場合は組み込みの構文診断に切り替わります
- `poron.maxNumberOfProblems`: 1ファイルあたりの診断上限

## 実装メモ

この Language Server は、Poron 本体の C++ lexer/parser (`src/libapolloron/src/poron_parser.cc`) に倣った軽量な JavaScript 実装です。定義ジャンプ・参照検索・補完・ホバーは `#include` 先のファイルをたどり、診断は `poron` 実行ファイルが使える場合は `poron --check` で実パーサーに委ねます（`#include` 先のエラーもそのファイルに表示されます）。型レベルの完全な静的検査は行いません。
