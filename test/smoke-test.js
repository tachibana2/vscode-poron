'use strict';

const assert = require('assert');
const cp = require('child_process');
const path = require('path');
const {
  analyzeText,
  buildGlobalCompletionItems,
  buildMemberCompletionItems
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

  return { request, notify, waitNotification };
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

async function main() {
  testParser();
  testCompletionData();
  await testLspProtocol();
  console.log('Poron language server smoke tests passed');
}

main().catch(error => {
  console.error(error);
  process.exit(1);
});
