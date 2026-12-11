# Poron Language Support for VS Code

Syntax highlighting, snippets, diagnostics, completion, hover, go-to-definition,
references, and document symbols for the **Poron** programming language (`.pn`) —
a fast, simple, C-like, function-oriented language with JSON as its native
structured type and built-in Tensor / neural-network libraries.

[Poron website](https://apolloron.org/poron/) · 日本語の説明は下半分にあります。

Source code and issue reports: [github.com/tachibana2/vscode-poron](https://github.com/tachibana2/vscode-poron)

## Install

Install **Poron Language Support by Apolloron** from the VS Code Marketplace,
or from the command line:

```bash
code --install-extension apolloron.vscode-poron
```

Then open any `.pn` file. No external npm dependencies — the bundled Language
Server runs on the Node/Electron runtime that ships with VS Code.

## A taste of Poron

```poron
int func fib(int n) {
    if (n < 2) { return n; }
    return fib(n - 1) + fib(n - 2);
}

func main() {
    json person = {"name": "Poron", "speed": "fast"};
    println(person.name);
    println(fib(20));
}
```

## Features

- Language recognition and TextMate syntax highlighting for `.pn` files
- Syntax diagnostics (unterminated strings/comments, mismatched brackets,
  declaration and control-flow errors, misuse of `function` / `class` / `struct`)
- Completion for keywords, types, built-in constants and functions,
  constructors such as `DateTime()`, namespace methods such as `JSON.*`,
  `Math.*`, `Tensor.*`, `NN.*`, `Np.*`, and `Optim.*`, plus functions,
  variables, and enums defined in the current file
- Hover information, go-to-definition, find-references, and document symbols
  (outline), within the current file
- Snippets for functions, control flow, enums, JSON objects, and more

## Settings

```json
{
  "poron.server.path": "",
  "poron.trace.server": "off",
  "poron.maxNumberOfProblems": 100
}
```

- `poron.server.path`: path to a custom `poron_lsp.js` server script
- `poron.trace.server`: `off` / `messages` / `verbose`
- `poron.maxNumberOfProblems`: maximum diagnostics per file

## Implementation notes

The Language Server is a lightweight JavaScript implementation modeled after
Poron's C++ lexer/parser. It performs single-file analysis of the file being
edited; it does not yet provide complete type-level static analysis or
cross-file analysis through includes.

---

# Poron Language Support for VS Code（日本語）

Poron（`.pn`）用の VS Code 拡張です。シンタックスハイライト、スニペット、
構文診断、補完、ホバー、定義ジャンプ、参照検索、ドキュメントシンボル
（アウトライン）を同梱の Language Server で提供します。外部 npm 依存は
ありません。

## インストール

VS Code Marketplace で **Poron Language Support by Apolloron** を検索するか、
コマンドラインから:

```bash
code --install-extension apolloron.vscode-poron
```

あとは `.pn` ファイルを開くだけです。Poron 本体については
[公式サイト](https://apolloron.org/poron/) をご覧ください。

## 機能

- `.pn` ファイルの言語認識とシンタックスハイライト
- 構文診断（未終了文字列・コメント、括弧不整合、宣言・制御構文のエラー、
  `function` / `class` / `struct` の誤用など）
- 補完（キーワード、型、組み込み定数・関数、`DateTime()` などの
  コンストラクタ、`JSON.*`、`Math.*`、`Tensor.*`、`NN.*`、`Np.*`、
  `Optim.*` などの名前空間メソッド、ファイル内で定義された
  関数・変数・enum）
- ホバー、定義ジャンプ、参照検索、ドキュメントシンボル（現在のファイル内）
- スニペット

## 設定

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

Language Server は Poron 本体の C++ lexer/parser に倣った軽量な
JavaScript 実装です。現在は編集中ファイルを対象にした single-file
analysis で、型レベルの完全な静的検査や include 先をまたいだ解析は
行いません。
