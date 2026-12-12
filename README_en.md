# Poron Language Support for VS Code

A VS Code extension for Poron (`.pn`). It bundles TextMate-based syntax highlighting and a Node.js Language Server that speaks LSP (Language Server Protocol) over stdio.

## Install

Install from the VS Code Marketplace: [Poron Language Support by Apolloron](https://marketplace.visualstudio.com/items?itemName=apolloron.vscode-poron)

For VSCodium and other Open VSX editors: [Open VSX](https://open-vsx.org/extension/apolloron/vscode-poron)

```
code --install-extension apolloron.vscode-poron
```

## Features

- Language recognition for `.pn` files
- Syntax highlighting for Poron's C-like syntax
- Diagnostics from the real Poron parser via `poron --check` (including errors inside `#include`d files) when a `poron` executable is available; built-in syntax diagnostics (unterminated strings and comments, mismatched brackets, declaration and control-flow errors, misuse of `function` / `class` / `struct`, and more) otherwise
- Completion
  - Keywords, types, and built-in constants
  - Global built-in functions
  - Constructors such as `DateTime()`
  - Namespace methods such as `JSON.*`, `Math.*`, `Tensor.*`, `NN.*`, `Np.*`, and `Optim.*`
  - Functions, variables, and enums defined in the current file and its `#include`s
- Hover information (types, keywords, built-in functions, and user-defined symbols)
- Go to definition (across `#include`d files)
- Find references (across `#include`d files)
- Document symbols (outline)
- Snippets

There are no external npm dependencies. The extension runs on the Node/Electron runtime bundled with VS Code.

## Directory layout

```text
client/extension.js          VS Code extension entry point and minimal LSP client
server/poron_lsp.js          Language Server implementation (JSON-RPC over stdio)
syntaxes/poron.tmLanguage.json
language-configuration.json
snippets/poron.json
test/smoke-test.js
```

## Development and verification

```bash
npm test
```

Alternatively:

```bash
npm run check
```

## Trying it in VS Code

### Option 1: Extension Development Host

1. Open this extension directory in VS Code
2. Press `F5` or run "Run Extension"
3. Open a `.pn` file in the Extension Development Host that starts

### Option 2: Install the VSIX

If the VSIX has already been generated, install it with:

```bash
code --install-extension vscode-poron-0.1.4.vsix
```

To regenerate the VSIX, run the following (this temporarily uses `@vscode/vsce`):

```bash
npx --yes @vscode/vsce@3.2.1 package
```

## Settings

The following settings can be changed in `settings.json`:

```json
{
  "poron.server.path": "",
  "poron.trace.server": "off",
  "poron.executable.path": "",
  "poron.maxNumberOfProblems": 100
}
```

- `poron.server.path`: Path to a custom `poron_lsp.js`
- `poron.trace.server`: `off` / `messages` / `verbose`
- `poron.executable.path`: Path to the `poron` executable used for diagnostics via `poron --check`; empty means look up `poron` on PATH. If it cannot be run, built-in syntax diagnostics are used instead
- `poron.maxNumberOfProblems`: Maximum number of diagnostics per file

## Implementation notes

This Language Server is a lightweight JavaScript implementation modeled after Poron's C++ lexer/parser (`src/libapolloron/src/poron_parser.cc`). It follows `#include` directives for go-to-definition, find-references, completion, and hover, and delegates diagnostics to the real parser through `poron --check` when a `poron` executable is available. It does not yet provide complete type-level static analysis.
