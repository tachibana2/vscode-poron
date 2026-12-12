'use strict';

const assert = require('assert');
const cp = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const {
  analyzeText,
  buildGlobalCompletionItems,
  buildMemberCompletionItems,
  extractIncludes,
  parseCheckDiagnostics,
  pathToUri
} = require('../server/poron_lsp.js');

function testParser() {
  const valid = [
    'func add(int a, int b) {',
    '    return a + b;',
    '}',
    '',
    'enum Status {',
    '    IDLE,',
    '    RUNNING,',
    '    STOPPED',
    '}',
    '',
    'json config = {"host": "localhost", "port": 8080};',
    'array values = [1, 2, 3,];',
    'for (int i = 0; i < values.length(); i = i + 1) {',
    '    if (i % 2 == 0) println(values[i]);',
    '}',
    'int n = 0;',
    'do { n = n + 1; } while (n < 3);',
    'switch (n) {',
    '    case 3:',
    '        println("three");',
    '        break;',
    '    default:',
    '        break;',
    '}',
    'println(add(1, 2), Status.RUNNING, config.host);'
  ].join('\n');
  const analysis = analyzeText(valid);
  assert.deepStrictEqual(analysis.diagnostics, []);
  assert(analysis.symbols.some(symbol => symbol.name === 'add' && symbol.kind === 12));
  assert(analysis.symbols.some(symbol => symbol.name === 'Status' && symbol.kind === 10));
  assert(analysis.symbols.some(symbol => symbol.name === 'config'));

  assert(analyzeText('function wrong() {}').diagnostics.length > 0);
  assert(analyzeText('class Wrong {}').diagnostics.length > 0);
  assert(analyzeText('int x = 1\nprintln(x);').diagnostics.length > 0);
  assert(analyzeText('int x = ;').diagnostics.length > 0);
  assert(analyzeText('string s = "unterminated;').diagnostics.length > 0);
  assert(analyzeText('if (true) { println("x");').diagnostics.length > 0);
}

function testCompletionData() {
  const globalItems = buildGlobalCompletionItems([]);
  assert(globalItems.some(item => item.label === 'println'));
  assert(globalItems.some(item => item.label === 'func'));
  assert(globalItems.some(item => item.label === 'json'));

  const jsonItems = buildMemberCompletionItems('JSON');
  assert(jsonItems.some(item => item.label === 'parse'));
  assert(jsonItems.some(item => item.label === 'stringify'));

  const genericItems = buildMemberCompletionItems(null);
  assert(genericItems.some(item => item.label === 'trim'));
  assert(genericItems.some(item => item.label === 'push'));
}

function makeFraming(child) {
  let buffer = Buffer.alloc(0);
  let nextId = 1;
  const pending = new Map();
  const notifications = [];
  const waiters = [];

  child.stdout.on('data', chunk => {
    buffer = Buffer.concat([buffer, chunk]);
    while (true) {
      const headerEnd = buffer.indexOf('\r\n\r\n');
      if (headerEnd < 0) break;
      const header = buffer.slice(0, headerEnd).toString('ascii');
      const match = /content-length:\s*(\d+)/i.exec(header);
      if (!match) {
        buffer = buffer.slice(headerEnd + 4);
        continue;
      }
      const length = parseInt(match[1], 10);
      const start = headerEnd + 4;
      if (buffer.length < start + length) break;
      const body = buffer.slice(start, start + length).toString('utf8');
      buffer = buffer.slice(start + length);
      const message = JSON.parse(body);
      if (Object.prototype.hasOwnProperty.call(message, 'id') && (message.result !== undefined || message.error !== undefined)) {
        const entry = pending.get(message.id);
        if (entry) {
          pending.delete(message.id);
          if (message.error) entry.reject(new Error(message.error.message));
          else entry.resolve(message.result);
        }
      } else if (message.method) {
        notifications.push(message);
        for (const waiter of waiters.splice(0)) waiter(message);
      }
    }
  });

  function send(message) {
    const body = Buffer.from(JSON.stringify(message), 'utf8');
    child.stdin.write(`Content-Length: ${body.length}\r\n\r\n`);
    child.stdin.write(body);
  }

  function request(method, params) {
    const id = nextId++;
    return new Promise((resolve, reject) => {
      pending.set(id, { resolve, reject });
      send({ jsonrpc: '2.0', id, method, params });
    });
  }

  function notify(method, params) {
    send({ jsonrpc: '2.0', method, params });
  }

  function waitNotification(method, timeoutMs) {
    const existing = notifications.find(message => message.method === method);
    if (existing) return Promise.resolve(existing);
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(`timed out waiting for ${method}`)), timeoutMs || 3000);
      const waiter = message => {
        if (message.method === method) {
          clearTimeout(timer);
          resolve(message);
        } else {
          waiters.push(waiter);
        }
      };
      waiters.push(waiter);
    });
  }

  function waitNotificationWhere(predicate, timeoutMs) {
    const existing = notifications.find(predicate);
    if (existing) return Promise.resolve(existing);
    return new Promise((resolve, reject) => {
      const timer = setTimeout(
        () => reject(new Error('timed out waiting for matching notification')),
        timeoutMs || 5000
      );
      const waiter = message => {
        if (predicate(message)) {
          clearTimeout(timer);
          resolve(message);
        } else {
          waiters.push(waiter);
        }
      };
      waiters.push(waiter);
    });
  }

  return { request, notify, waitNotification, waitNotificationWhere, notifications };
}

async function testLspProtocol() {
  const serverPath = path.join(__dirname, '..', 'server', 'poron_lsp.js');
  const child = cp.spawn(process.execPath, [serverPath], { stdio: ['pipe', 'pipe', 'pipe'] });
  const io = makeFraming(child);
  try {
    const initialize = await io.request('initialize', {
      processId: process.pid,
      rootUri: null,
      capabilities: {},
      initializationOptions: { maxNumberOfProblems: 100, trace: 'off' }
    });
    assert(initialize.capabilities.completionProvider);
    assert.strictEqual(initialize.serverInfo.name, 'poron-lsp');
    io.notify('initialized', {});

    const uri = 'file:///tmp/poron-lsp-smoke.pn';
    const text = 'func answer() {\n    return 42;\n}\nprintln(answer());\n';
    io.notify('textDocument/didOpen', {
      textDocument: { uri, languageId: 'poron', version: 1, text }
    });
    const diagnosticsNotification = await io.waitNotification('textDocument/publishDiagnostics', 3000);
    assert.strictEqual(diagnosticsNotification.params.uri, uri);
    assert.deepStrictEqual(diagnosticsNotification.params.diagnostics, []);

    const completion = await io.request('textDocument/completion', {
      textDocument: { uri },
      position: { line: 3, character: 2 }
    });
    assert((completion.items || []).some(item => item.label === 'println'));

    const hover = await io.request('textDocument/hover', {
      textDocument: { uri },
      position: { line: 0, character: 6 }
    });
    assert(hover && hover.contents && hover.contents.value.includes('answer'));

    const definition = await io.request('textDocument/definition', {
      textDocument: { uri },
      position: { line: 3, character: 10 }
    });
    assert(Array.isArray(definition));
    assert(definition.some(location => location.range.start.line === 0));

    const symbols = await io.request('textDocument/documentSymbol', { textDocument: { uri } });
    assert(symbols.some(symbol => symbol.name === 'answer' && symbol.kind === 12));

    await io.request('shutdown', {});
    io.notify('exit', {});
  } finally {
    child.kill();
  }
}

function testIncludeExtraction() {
  const text = [
    '#include "lib.pn"',
    '  #include "sub/deep.pn"',
    '#if 0',
    '#include "disabled.pn"',
    '#if 1',
    '#include "also-disabled.pn"',
    '#endif',
    '#endif',
    '#if 1',
    '#include "enabled.pn"',
    '#endif',
    '#includefoo "not-a-directive.pn"',
    '#include <angle.pn>',
    'include("runtime.pn");'
  ].join('\n');
  assert.deepStrictEqual(
    extractIncludes(text).map(include => include.path),
    ['lib.pn', 'sub/deep.pn', 'enabled.pn']
  );
}

function testCheckDiagnosticParsing() {
  const main = '/work/project/main.pn';
  const temp = '/work/project/.poron-check-1-2-main.pn';
  const stderr = [
    "Error: Expected expression in '/work/project/.poron-check-1-2-main.pn' (line 2, column 9)",
    '  > int x = ;',
    '            ^',
    "Error: Bad lib in './sub/lib.pn' (line 1, column 16)",
    '  > int libvalue = ;',
    "Error: Cannot open file './nope.pn' in '/work/project/.poron-check-1-2-main.pn' (line 1)",
    'Error: Function not defined (line 3)',
    '  > println(nope());',
    'some unrelated noise'
  ].join('\n');
  const byUri = parseCheckDiagnostics(stderr, main, temp);
  const mainDiags = byUri.get(pathToUri(main));
  assert.strictEqual(mainDiags.length, 3);
  assert.strictEqual(mainDiags[0].range.start.line, 1);
  assert.strictEqual(mainDiags[0].range.start.character, 8);
  assert(mainDiags[0].message.includes('Expected expression'));
  assert.strictEqual(mainDiags[1].range.start.line, 0);
  assert.strictEqual(mainDiags[2].range.start.line, 2);
  const libDiags = byUri.get(pathToUri('/work/project/sub/lib.pn'));
  assert.strictEqual(libDiags.length, 1);
  assert.strictEqual(libDiags[0].range.start.character, 15);
}

async function startServer(initializationOptions) {
  const serverPath = path.join(__dirname, '..', 'server', 'poron_lsp.js');
  const child = cp.spawn(process.execPath, [serverPath], { stdio: ['pipe', 'pipe', 'pipe'] });
  const io = makeFraming(child);
  await io.request('initialize', {
    processId: process.pid,
    rootUri: null,
    capabilities: {},
    initializationOptions: Object.assign(
      { maxNumberOfProblems: 100, trace: 'off' },
      initializationOptions || {}
    )
  });
  io.notify('initialized', {});
  return { child, io };
}

async function stopServer(server) {
  try {
    await server.io.request('shutdown', {});
    server.io.notify('exit', {});
  } catch (_) {
    // Fall through to kill.
  }
  server.child.kill();
}

function diagnosticsWaiter(io, uri, predicate) {
  return io.waitNotificationWhere(message =>
    message.method === 'textDocument/publishDiagnostics' &&
    message.params.uri === uri &&
    predicate(message.params.diagnostics), 8000);
}

async function testIncludeGraph() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'poron-lsp-include-'));
  fs.mkdirSync(path.join(dir, 'sub'));
  fs.writeFileSync(path.join(dir, 'sub', 'deep.pn'),
    'func deepFunc() {\n    return 42;\n}\n');
  const libText = '#include "sub/deep.pn"\nfunc libFunc() {\n    return deepFunc();\n}\n';
  fs.writeFileSync(path.join(dir, 'lib.pn'), libText);
  fs.writeFileSync(path.join(dir, 'a.pn'), '#include "b.pn"\nfunc aFunc() { return 1; }\n');
  fs.writeFileSync(path.join(dir, 'b.pn'), '#include "a.pn"\nfunc cycleFunc() { return aFunc(); }\n');
  const mainText = [
    '#include "lib.pn"',
    '#include "a.pn"',
    '#include "missing.pn"',
    'println(libFunc());',
    'println(deepFunc());',
    'println(cycleFunc());',
    'println(bufferOnlyFunc());',
    ''
  ].join('\n');
  fs.writeFileSync(path.join(dir, 'main.pn'), mainText);

  const server = await startServer({ executablePath: '/nonexistent/poron-xyz' });
  const io = server.io;
  try {
    const mainUri = pathToUri(path.join(dir, 'main.pn'));
    const libUri = pathToUri(path.join(dir, 'lib.pn'));
    io.notify('textDocument/didOpen', {
      textDocument: { uri: mainUri, languageId: 'poron', version: 1, text: mainText }
    });
    /* Unsaved buffer override: bufferOnlyFunc exists only in the open
     * buffer of lib.pn, not on disk. */
    io.notify('textDocument/didOpen', {
      textDocument: {
        uri: libUri,
        languageId: 'poron',
        version: 1,
        text: libText + 'func bufferOnlyFunc() { return 7; }\n'
      }
    });

    async function definitionAt(line, character) {
      return io.request('textDocument/definition', {
        textDocument: { uri: mainUri },
        position: { line, character }
      });
    }
    const libDef = await definitionAt(3, 10);
    assert(libDef.some(loc => loc.uri === libUri && loc.range.start.line === 1),
      'definition in directly included file');
    const deepDef = await definitionAt(4, 10);
    assert(deepDef.some(loc =>
      loc.uri === pathToUri(path.join(dir, 'sub', 'deep.pn')) &&
      loc.range.start.line === 0), 'definition in nested include');
    const cycleDef = await definitionAt(5, 10);
    assert(cycleDef.some(loc => loc.uri === pathToUri(path.join(dir, 'b.pn'))),
      'definition through include cycle');
    const bufferDef = await definitionAt(6, 10);
    assert(bufferDef.some(loc => loc.uri === libUri && loc.range.start.line === 4),
      'definition from unsaved buffer override');

    const completion = await io.request('textDocument/completion', {
      textDocument: { uri: mainUri },
      position: { line: 3, character: 2 }
    });
    const labels = (completion.items || []).map(item => item.label);
    assert(labels.includes('libFunc') && labels.includes('deepFunc'),
      'completion includes included symbols');

    const references = await io.request('textDocument/references', {
      textDocument: { uri: mainUri },
      position: { line: 3, character: 10 },
      context: { includeDeclaration: true }
    });
    assert(references.some(loc => loc.uri === mainUri), 'reference in main file');
    assert(references.some(loc => loc.uri === libUri), 'reference in included file');

    const hover = await io.request('textDocument/hover', {
      textDocument: { uri: mainUri },
      position: { line: 4, character: 10 }
    });
    assert(hover && hover.contents.value.includes('deepFunc'),
      'hover for included symbol');
  } finally {
    await stopServer(server);
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

async function testCheckDiagnostics() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'poron-lsp-check-'));
  const libPath = path.join(dir, 'lib.pn');
  fs.writeFileSync(libPath, 'int libValue = 1;\n');
  const mainText = '#include "lib.pn"\nprintln(libValue);\n';
  fs.writeFileSync(path.join(dir, 'main.pn'), mainText);
  const fake = path.join(dir, 'fake-poron');
  fs.writeFileSync(fake, [
    '#!/bin/sh',
    'if grep -q FIXED "$2"; then exit 0; fi',
    'echo "Error: Fake main error in \'$2\' (line 2, column 3)" >&2',
    'echo "  > println(libValue);" >&2',
    `echo "Error: Fake lib error in '${libPath}' (line 1)" >&2`,
    'exit 1',
    ''
  ].join('\n'));
  fs.chmodSync(fake, 0o755);

  const server = await startServer({ executablePath: fake });
  const io = server.io;
  try {
    const mainUri = pathToUri(path.join(dir, 'main.pn'));
    const libUri = pathToUri(libPath);
    io.notify('textDocument/didOpen', {
      textDocument: { uri: mainUri, languageId: 'poron', version: 1, text: mainText }
    });
    const mainDiag = await diagnosticsWaiter(io, mainUri,
      diags => diags.some(d => d.message.includes('Fake main error')));
    assert.strictEqual(mainDiag.params.diagnostics[0].range.start.line, 1);
    assert.strictEqual(mainDiag.params.diagnostics[0].range.start.character, 2);
    await diagnosticsWaiter(io, libUri,
      diags => diags.some(d => d.message.includes('Fake lib error')));

    /* Editing the buffer (checked via a temp copy) to a fixed version
     * clears diagnostics on both the main and the included file. */
    io.notify('textDocument/didChange', {
      textDocument: { uri: mainUri, version: 2 },
      contentChanges: [{ text: mainText + '// FIXED\n' }]
    });
    await diagnosticsWaiter(io, mainUri, diags => diags.length === 0);
    await diagnosticsWaiter(io, libUri, diags => diags.length === 0);
    const leftovers = fs.readdirSync(dir).filter(name => name.startsWith('.poron-check-'));
    assert.deepStrictEqual(leftovers, [], 'temp check files are cleaned up');
  } finally {
    await stopServer(server);
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

async function testCheckFallback() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'poron-lsp-fallback-'));
  const server = await startServer({ executablePath: '/nonexistent/poron-xyz' });
  try {
    const uri = pathToUri(path.join(dir, 'bad.pn'));
    server.io.notify('textDocument/didOpen', {
      textDocument: { uri, languageId: 'poron', version: 1, text: 'int x = ;\n' }
    });
    const notification = await diagnosticsWaiter(server.io, uri,
      diags => diags.length > 0);
    assert(notification.params.diagnostics.length > 0,
      'JS diagnostics used when executable is missing');
  } finally {
    await stopServer(server);
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

async function main() {
  testParser();
  testCompletionData();
  testIncludeExtraction();
  testCheckDiagnosticParsing();
  await testLspProtocol();
  await testIncludeGraph();
  await testCheckDiagnostics();
  await testCheckFallback();
  console.log('Poron language server smoke tests passed');
}

main().catch(error => {
  console.error(error);
  process.exit(1);
});
