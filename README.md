# Poron Language Support for VS Code

Syntax highlighting, snippets, diagnostics, completion, hover, go-to-definition,
references, and document symbols for the **Poron** programming language (`.pn`) —
a fast, simple, C-like, function-oriented language with JSON as its native
structured type and built-in Tensor / neural-network libraries.

[Poron website](https://apolloron.org/poron/) · 日本語の説明は下半分にあります。

Source code and issue reports: [github.com/tachibana2/vscode-poron](https://github.com/tachibana2/vscode-poron)

## Install

Install **Poron Language Support by Apolloron** from the
[VS Code Marketplace](https://marketplace.visualstudio.com/items?itemName=apolloron.vscode-poron),
from [Open VSX](https://open-vsx.org/extension/apolloron/vscode-poron)
(for VSCodium and other Open VSX editors), or from the command line:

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
- Diagnostics from the real Poron parser via `poron --check` (including
  errors inside `#include`d files) when a `poron` executable is available;
  built-in syntax diagnostics (unterminated strings/comments, mismatched
  brackets, declaration and control-flow errors, misuse of
  `function` / `class` / `struct`) otherwise
- Completion for keywords, types, built-in constants and functions,
  constructors such as `DateTime()`, namespace methods such as `JSON.*`,
  `Math.*`, `Tensor.*`, `NN.*`, `Np.*`, and `Optim.*`, plus functions,
  variables, and enums defined in the current file and its `#include`s
- Hover information, go-to-definition and find-references across
  `#include`d files, and document symbols (outline) for the current file
- Snippets for functions, control flow, enums, JSON objects, and more

## Settings

```json
{
  "poron.server.path": "",
  "poron.trace.server": "off",
  "poron.executable.path": "",
  "poron.maxNumberOfProblems": 100
}
```

- `poron.server.path`: path to a custom `poron_lsp.js` server script
- `poron.trace.server`: `off` / `messages` / `verbose`
- `poron.executable.path`: path to the `poron` executable used for
  diagnostics via `poron --check`; empty means look up `poron` on PATH.
  If it cannot be run, built-in syntax diagnostics are used instead
- `poron.maxNumberOfProblems`: maximum diagnostics per file

## Implementation notes

The Language Server is a lightweight JavaScript implementation modeled after
Poron's C++ lexer/parser. It follows `#include` directives for
go-to-definition, find-references, completion, and hover, and delegates
diagnostics to the real parser through `poron --check` when a `poron`
executable is available. It does not yet provide complete type-level
static analysis.

---

# Poron Language Support for VS Code（日本語）

Poron（`.pn`）用の VS Code 拡張です。シンタックスハイライト、スニペット、
構文診断、補完、ホバー、定義ジャンプ、参照検索、ドキュメントシンボル
（アウトライン）を同梱の Language Server で提供します。外部 npm 依存は
ありません。

## インストール

[VS Code Marketplace](https://marketplace.visualstudio.com/items?itemName=apolloron.vscode-poron)
または [Open VSX](https://open-vsx.org/extension/apolloron/vscode-poron)
（VSCodium など Open VSX 対応エディタ用）で
**Poron Language Support by Apolloron** を検索するか、コマンドラインから:

```bash
code --install-extension apolloron.vscode-poron
```

あとは `.pn` ファイルを開くだけです。Poron 本体については
[公式サイト](https://apolloron.org/poron/) をご覧ください。

## 機能

- `.pn` ファイルの言語認識とシンタックスハイライト
- 診断（`poron` 実行ファイルが使える場合は `poron --check` による
  実パーサーの診断で、`#include` 先のエラーも含む。使えない場合は
  未終了文字列・コメント、括弧不整合、宣言・制御構文のエラー、
  `function` / `class` / `struct` の誤用などの組み込み構文診断）
- 補完（キーワード、型、組み込み定数・関数、`DateTime()` などの
  コンストラクタ、`JSON.*`、`Math.*`、`Tensor.*`、`NN.*`、`Np.*`、
  `Optim.*` などの名前空間メソッド、ファイル内と `#include` 先で
  定義された関数・変数・enum）
- ホバー、定義ジャンプ、参照検索（`#include` 先のファイルも対象）、
  ドキュメントシンボル（現在のファイル内）
- スニペット

## 設定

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

Language Server は Poron 本体の C++ lexer/parser に倣った軽量な
JavaScript 実装です。定義ジャンプ・参照検索・補完・ホバーは
`#include` 先をたどり、診断は `poron` 実行ファイルが使える場合は
`poron --check` で実パーサーに委ねます。型レベルの完全な静的検査は
行いません。
