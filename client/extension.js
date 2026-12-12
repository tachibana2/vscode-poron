'use strict';

const vscode = require('vscode');
const cp = require('child_process');
const path = require('path');

class MiniLspClient {
  constructor(context, output) {
    this.context = context;
    this.output = output;
    this.child = null;
    this.buffer = Buffer.alloc(0);
    this.nextId = 1;
    this.pending = new Map();
    this.notificationHandlers = new Map();
    this.started = false;
  }

  log(message) {
    this.output.appendLine(`[client] ${message}`);
  }

  serverPath() {
    const configured = vscode.workspace.getConfiguration('poron').get('server.path', '');
    if (configured && path.isAbsolute(configured)) return configured;
    if (configured) return this.context.asAbsolutePath(configured);
    return this.context.asAbsolutePath(path.join('server', 'poron_lsp.js'));
  }

  start() {
    if (this.child) return;
    const server = this.serverPath();
    const env = Object.assign({}, process.env, { ELECTRON_RUN_AS_NODE: '1' });
    this.child = cp.spawn(process.execPath, [server], {
      env,
      stdio: ['pipe', 'pipe', 'pipe']
    });
    this.child.on('error', error => {
      this.log(`failed to start server: ${error.message}`);
      vscode.window.showErrorMessage(`Poron Language Server を起動できませんでした: ${error.message}`);
    });
    this.child.on('exit', (code, signal) => {
      this.log(`server exited: code=${code} signal=${signal || ''}`);
      for (const pending of this.pending.values()) {
        clearTimeout(pending.timer);
        pending.reject(new Error('Poron language server exited'));
      }
      this.pending.clear();
      this.child = null;
    });
    this.child.stdout.on('data', chunk => {
      this.buffer = Buffer.concat([this.buffer, chunk]);
      this.processMessages();
    });
    this.child.stderr.on('data', chunk => {
      const text = chunk.toString();
      for (const line of text.split(/\r?\n/)) {
        if (line) this.output.appendLine(line);
      }
    });
  }

  processMessages() {
    while (true) {
      const headerEnd = this.buffer.indexOf('\r\n\r\n');
      if (headerEnd < 0) return;
      const header = this.buffer.slice(0, headerEnd).toString('ascii');
      const match = /content-length:\s*(\d+)/i.exec(header);
      if (!match) {
        this.buffer = this.buffer.slice(headerEnd + 4);
        continue;
      }
      const length = parseInt(match[1], 10);
      const start = headerEnd + 4;
      if (this.buffer.length < start + length) return;
      const body = this.buffer.slice(start, start + length).toString('utf8');
      this.buffer = this.buffer.slice(start + length);
      let message;
      try {
        message = JSON.parse(body);
      } catch (error) {
        this.log(`invalid server message: ${error.message}`);
        continue;
      }
      this.handleMessage(message);
    }
  }

  handleMessage(message) {
    if (Object.prototype.hasOwnProperty.call(message, 'id') && (message.result !== undefined || message.error !== undefined)) {
      const pending = this.pending.get(message.id);
      if (!pending) return;
      this.pending.delete(message.id);
      clearTimeout(pending.timer);
      if (message.error) pending.reject(new Error(message.error.message || 'LSP request failed'));
      else pending.resolve(message.result);
      return;
    }
    if (message.method) {
      const handler = this.notificationHandlers.get(message.method);
      if (handler) handler(message.params || {});
    }
  }

  sendMessage(message) {
    if (!this.child || !this.child.stdin.writable) throw new Error('Poron language server is not running');
    const json = JSON.stringify(message);
    const payload = Buffer.from(json, 'utf8');
    this.child.stdin.write(`Content-Length: ${payload.length}\r\n\r\n`);
    this.child.stdin.write(payload);
  }

  request(method, params) {
    const id = this.nextId++;
    const message = { jsonrpc: '2.0', id, method, params: params || {} };
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`Poron LSP request timed out: ${method}`));
      }, 10000);
      this.pending.set(id, { resolve, reject, timer });
      try {
        this.sendMessage(message);
      } catch (error) {
        clearTimeout(timer);
        this.pending.delete(id);
        reject(error);
      }
    });
  }

  notify(method, params) {
    try {
      this.sendMessage({ jsonrpc: '2.0', method, params: params || {} });
    } catch (error) {
      this.log(error.message);
    }
  }

  onNotification(method, handler) {
    this.notificationHandlers.set(method, handler);
  }

  async stop() {
    if (!this.child) return;
    try {
      await this.request('shutdown', {});
      this.notify('exit', {});
    } catch (_) {
      // Fall through to kill.
    }
    if (this.child) this.child.kill();
    this.child = null;
  }
}

function isPoronDocument(document) {
  return document && (document.languageId === 'poron' || document.fileName.endsWith('.pn'));
}

function uriOf(document) {
  return document.uri.toString();
}

function rangeFromLsp(range) {
  return new vscode.Range(
    new vscode.Position(range.start.line, range.start.character),
    new vscode.Position(range.end.line, range.end.character)
  );
}

function locationFromLsp(location) {
  return new vscode.Location(vscode.Uri.parse(location.uri), rangeFromLsp(location.range));
}

function documentationFromLsp(value) {
  if (!value) return undefined;
  if (typeof value === 'string') return new vscode.MarkdownString(value);
  if (value.kind === 'markdown') return new vscode.MarkdownString(value.value);
  if (value.kind === 'plaintext') return value.value;
  return undefined;
}

function completionItemFromLsp(item) {
  const kind = typeof item.kind === 'number' ? Math.max(0, item.kind - 1) : vscode.CompletionItemKind.Text;
  const result = new vscode.CompletionItem(item.label, kind);
  if (item.detail) result.detail = item.detail;
  const doc = documentationFromLsp(item.documentation);
  if (doc) result.documentation = doc;
  if (item.insertText) {
    result.insertText = item.insertTextFormat === 2 ? new vscode.SnippetString(item.insertText) : item.insertText;
  }
  if (item.filterText) result.filterText = item.filterText;
  if (item.sortText) result.sortText = item.sortText;
  return result;
}

function symbolInformationFromLsp(symbol) {
  const kind = Math.max(0, (symbol.kind || 1) - 1);
  return new vscode.SymbolInformation(
    symbol.name,
    kind,
    symbol.containerName || '',
    locationFromLsp(symbol.location)
  );
}

function severityFromLsp(severity) {
  switch (severity) {
    case 1: return vscode.DiagnosticSeverity.Error;
    case 2: return vscode.DiagnosticSeverity.Warning;
    case 3: return vscode.DiagnosticSeverity.Information;
    case 4: return vscode.DiagnosticSeverity.Hint;
    default: return vscode.DiagnosticSeverity.Error;
  }
}

let client;
let diagnosticCollection;
let outputChannel;
const openedDocuments = new Set();

async function activate(context) {
  outputChannel = vscode.window.createOutputChannel('Poron Language Server');
  diagnosticCollection = vscode.languages.createDiagnosticCollection('poron');
  context.subscriptions.push(outputChannel, diagnosticCollection);

  client = new MiniLspClient(context, outputChannel);
  client.start();
  context.subscriptions.push({ dispose: () => { client.stop(); } });

  client.onNotification('textDocument/publishDiagnostics', params => {
    const uri = vscode.Uri.parse(params.uri);
    const diagnostics = (params.diagnostics || []).map(diagnostic => {
      const result = new vscode.Diagnostic(
        rangeFromLsp(diagnostic.range),
        diagnostic.message,
        severityFromLsp(diagnostic.severity)
      );
      result.source = diagnostic.source || 'poron';
      return result;
    });
    diagnosticCollection.set(uri, diagnostics);
  });

  const configuration = vscode.workspace.getConfiguration('poron');
  const workspaceFolders = (vscode.workspace.workspaceFolders || []).map(folder => ({
    uri: folder.uri.toString(),
    name: folder.name
  }));
  const rootUri = workspaceFolders.length ? workspaceFolders[0].uri : null;

  await client.request('initialize', {
    processId: process.pid,
    rootUri,
    capabilities: {
      textDocument: {
        synchronization: { dynamicRegistration: false, willSave: false, willSaveWaitUntil: false, didSave: true },
        completion: { dynamicRegistration: false, completionItem: { snippetSupport: true, documentationFormat: ['markdown', 'plaintext'] } },
        hover: { dynamicRegistration: false, contentFormat: ['markdown', 'plaintext'] },
        definition: { dynamicRegistration: false },
        references: { dynamicRegistration: false },
        documentSymbol: { dynamicRegistration: false }
      },
      workspace: { workspaceFolders: true, configuration: true }
    },
    initializationOptions: {
      maxNumberOfProblems: configuration.get('maxNumberOfProblems', 100),
      trace: configuration.get('trace.server', 'off'),
      executablePath: configuration.get('executable.path', '')
    },
    workspaceFolders
  });
  client.notify('initialized', {});

  function openDocument(document) {
    if (!isPoronDocument(document)) return;
    const uri = uriOf(document);
    if (openedDocuments.has(uri)) return;
    openedDocuments.add(uri);
    client.notify('textDocument/didOpen', {
      textDocument: {
        uri,
        languageId: 'poron',
        version: document.version,
        text: document.getText()
      }
    });
  }

  for (const document of vscode.workspace.textDocuments) openDocument(document);

  context.subscriptions.push(vscode.workspace.onDidOpenTextDocument(openDocument));
  context.subscriptions.push(vscode.workspace.onDidChangeTextDocument(event => {
    if (!isPoronDocument(event.document)) return;
    const uri = uriOf(event.document);
    if (!openedDocuments.has(uri)) openDocument(event.document);
    client.notify('textDocument/didChange', {
      textDocument: { uri, version: event.document.version },
      contentChanges: [{ text: event.document.getText() }]
    });
  }));
  context.subscriptions.push(vscode.workspace.onDidSaveTextDocument(document => {
    if (!isPoronDocument(document)) return;
    client.notify('textDocument/didSave', { textDocument: { uri: uriOf(document) } });
  }));
  context.subscriptions.push(vscode.workspace.onDidCloseTextDocument(document => {
    if (!isPoronDocument(document)) return;
    const uri = uriOf(document);
    openedDocuments.delete(uri);
    client.notify('textDocument/didClose', { textDocument: { uri } });
    diagnosticCollection.delete(document.uri);
  }));
  context.subscriptions.push(vscode.workspace.onDidChangeConfiguration(() => {
    const updated = vscode.workspace.getConfiguration('poron');
    client.notify('workspace/didChangeConfiguration', {
      settings: {
        poron: {
          maxNumberOfProblems: updated.get('maxNumberOfProblems', 100),
          trace: { server: updated.get('trace.server', 'off') },
          executable: { path: updated.get('executable.path', '') }
        }
      }
    });
  }));

  const selectors = [
    { language: 'poron', scheme: 'file' },
    { language: 'poron', scheme: 'untitled' }
  ];

  context.subscriptions.push(vscode.languages.registerCompletionItemProvider(selectors, {
    async provideCompletionItems(document, position) {
      const result = await client.request('textDocument/completion', {
        textDocument: { uri: uriOf(document) },
        position: { line: position.line, character: position.character }
      });
      const items = Array.isArray(result) ? result : (result && result.items) || [];
      return items.map(completionItemFromLsp);
    }
  }, '.', '"', "'"));

  context.subscriptions.push(vscode.languages.registerHoverProvider(selectors, {
    async provideHover(document, position) {
      const result = await client.request('textDocument/hover', {
        textDocument: { uri: uriOf(document) },
        position: { line: position.line, character: position.character }
      });
      if (!result || !result.contents) return undefined;
      const markdown = documentationFromLsp(result.contents);
      if (!markdown) return undefined;
      return new vscode.Hover(markdown, result.range ? rangeFromLsp(result.range) : undefined);
    }
  }));

  context.subscriptions.push(vscode.languages.registerDefinitionProvider(selectors, {
    async provideDefinition(document, position) {
      const result = await client.request('textDocument/definition', {
        textDocument: { uri: uriOf(document) },
        position: { line: position.line, character: position.character }
      });
      if (!result) return undefined;
      const locations = Array.isArray(result) ? result : [result];
      return locations.map(locationFromLsp);
    }
  }));

  context.subscriptions.push(vscode.languages.registerReferenceProvider(selectors, {
    async provideReferences(document, position, context) {
      const result = await client.request('textDocument/references', {
        textDocument: { uri: uriOf(document) },
        position: { line: position.line, character: position.character },
        context: { includeDeclaration: !!context.includeDeclaration }
      });
      return (result || []).map(locationFromLsp);
    }
  }));

  context.subscriptions.push(vscode.languages.registerDocumentSymbolProvider(selectors, {
    async provideDocumentSymbols(document) {
      const result = await client.request('textDocument/documentSymbol', {
        textDocument: { uri: uriOf(document) }
      });
      return (result || []).map(symbolInformationFromLsp);
    }
  }));
}

function deactivate() {
  if (client) return client.stop();
  return undefined;
}

module.exports = { activate, deactivate };
