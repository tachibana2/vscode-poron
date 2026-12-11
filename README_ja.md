# Poron Language Support for VS Code

Poron (`.pn`) 用の VS Code 拡張です。TextMate によるシンタックスハイライトと、stdio 上で LSP (Language Server Protocol) を喋る Node.js 製 Language Server を同梱しています。

## インストール

VS Code Marketplace からインストールできます: [Poron Language Support by Apolloron](https://marketplace.visualstudio.com/items?itemName=apolloron.vscode-poron)

```
code --install-extension apolloron.vscode-poron
```

## 機能

- `.pn` ファイルの言語認識
- C ライクな Poron 構文のシンタックスハイライト
- 構文診断（未終了文字列・コメント、括弧不整合、宣言・制御構文のエラー、`function` / `class` / `struct` の誤用など）
- 補完
  - キーワード、型、組み込み定数
  - グローバル組み込み関数
  - `DateTime()` などのコンストラクタ
  - `JSON.*`、`Math.*`、`Tensor.*`、`NN.*`、`Np.*`、`Optim.*` などの名前空間メソッド
  - ファイル内で定義された関数・変数・enum
- ホバー（型・キーワード・組み込み関数・ユーザー定義シンボル）
- 定義ジャンプ（現在のファイル内）
- 参照検索（現在のファイル内）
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
code --install-extension vscode-poron-0.1.2.vsix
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
  "poron.maxNumberOfProblems": 100
}
```

- `poron.server.path`: 独自の `poron_lsp.js` を使う場合のパス
- `poron.trace.server`: `off` / `messages` / `verbose`
- `poron.maxNumberOfProblems`: 1ファイルあたりの診断上限

## 実装メモ

この Language Server は、Poron 本体の C++ lexer/parser (`src/libapolloron/src/poron_parser.cc`) に倣った軽量な JavaScript 実装です。現在は編集中ファイルを対象にした single-file analysis で、型レベルの完全な静的検査や include 先をまたいだ解析は行いません。
