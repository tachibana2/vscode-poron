#!/usr/bin/env node
/*
 * Poron Language Server
 * A dependency-free, stdio-based LSP implementation for Poron (.pn).
 */
'use strict';

const fs = require('fs');
const path = require('path');
const childProcess = require('child_process');
const nodeUrl = require('url');

const LSP = {
  DiagnosticSeverity: { Error: 1, Warning: 2, Information: 3, Hint: 4 },
  CompletionItemKind: {
    Text: 1, Method: 2, Function: 3, Constructor: 4, Field: 5, Variable: 6,
    Class: 7, Interface: 8, Module: 9, Property: 10, Unit: 11, Value: 12,
    Enum: 13, Keyword: 14, Snippet: 15, Color: 16, File: 17, Reference: 18,
    Folder: 19, EnumMember: 20, Constant: 21, Struct: 22, Event: 23,
    Operator: 24, TypeParameter: 25
  },
  SymbolKind: {
    File: 1, Module: 2, Namespace: 3, Package: 4, Class: 5, Method: 6,
    Property: 7, Field: 8, Constructor: 9, Enum: 10, Interface: 11,
    Function: 12, Variable: 13, Constant: 14, String: 15, Number: 16,
    Boolean: 17, Array: 18, Object: 19, Key: 20, Null: 21, EnumMember: 22,
    Struct: 23, Event: 24, Operator: 25, TypeParameter: 26
  },
  TextDocumentSyncKind: { None: 0, Full: 1, Incremental: 2 }
};

const TYPE_WORDS = [
  'string', 'int', 'float', 'bool', 'array', 'json', 'datetime', 'socket',
  'httpstream', 'ftpstream', 'strkeys', 'strlist', 'strsheet', 'mimeheader',
  'emailparser', 'emailcomposer', 'imapstream', 'imapmailboxlist', 'imapsearch',
  'imapmail', 'pop3stream', 'smtpstream', 'mariadbclient'
];
const TYPE_SET = new Set(TYPE_WORDS);
const RESERVED_TYPE_WORDS = new Set(TYPE_WORDS.concat(['number']));

const KEYWORDS = [
  'if', 'else', 'while', 'do', 'for', 'break', 'continue', 'return', 'func',
  'memo', 'var', 'const', 'typeof', 'enum', 'switch', 'case', 'default',
  'class', 'struct', 'function'
];
const KEYWORD_SET = new Set(KEYWORDS);
const LITERAL_WORDS = new Set(['true', 'false', 'null', 'undefined']);

const CONSTANT_ITEMS = [
  ['INT_MAX', 'int の最大値（C の LONG_MAX 相当）'],
  ['INT_MIN', 'int の最小値（C の LONG_MIN 相当）'],
  ['__func__', '現在の関数名。関数外では空文字列'],
  ['__LINE__', 'ソースコード上の行番号'],
  ['__FILE__', '実行中の Poron ソースファイル名']
];

const GLOBAL_FUNCTIONS = [
  ['print', 'print(value, ...)', '値を標準出力へ出力します。'],
  ['println', 'println(value, ...)', '値を改行付きで標準出力へ出力します。'],
  ['eprint', 'eprint(value, ...)', '値を標準エラー出力へ出力します。'],
  ['printf', 'printf(format, ...)', '書式付き出力を行います。'],
  ['sprintf', 'sprintf(format, ...)', '書式付き文字列を返します。'],
  ['input', 'input([prompt])', '標準入力から文字列を読み取ります。'],
  ['exit', 'exit([code])', 'プロセスを終了します。'],
  ['quit', 'quit([code])', 'REPL/プロセスを終了します。'],
  ['len', 'len(value)', '文字列・配列・連想配列などの長さを返します。'],
  ['typeof', 'typeof(value)', '実行時の型タグを文字列で返します。'],
  ['atoi', 'atoi(value)', '文字列を整数へ変換します。'],
  ['atof', 'atof(value)', '文字列を浮動小数点数へ変換します。'],
  ['itoa', 'itoa(value)', '整数を文字列へ変換します。'],
  ['ltoa', 'ltoa(value)', 'long整数を文字列へ変換します。'],
  ['dtoa', 'dtoa(value)', '浮動小数点数を文字列へ変換します。'],
  ['dtoa_lang', 'dtoa_lang(value, lang)', '言語指定で数値を文字列へ変換します。'],
  ['str', 'str(value)', '値を文字列へ変換します。'],
  ['int', 'int(value)', '値を int へ変換します。'],
  ['float', 'float(value)', '値を float へ変換します。'],
  ['string', 'string(value)', '値を string へ変換します。'],
  ['bool', 'bool(value)', '値を bool へ変換します。'],
  ['json', 'json(value)', '値を json へ変換します。'],
  ['array', 'array(value)', '値を array へ変換します。'],
  ['now', 'now()', '現在の UNIX タイムスタンプを返します。'],
  ['now_usec', 'now_usec()', '現在時刻をマイクロ秒単位で返します。'],
  ['time', 'time()', '現在時刻を秒単位の浮動小数点数で返します。'],
  ['sleep', 'sleep(seconds)', '指定秒数スリープします。'],
  ['poron_version', 'poron_version()', 'Poron のバージョン文字列を返します。'],
  ['vercmp', 'vercmp(a, b)', 'バージョン文字列を比較します。'],
  ['lexcmp', 'lexcmp(a, b)', '文字列を辞書順で比較します。'],
  ['min', 'min(a, b, ...)', '最小値を返します。'],
  ['max', 'max(a, b, ...)', '最大値を返します。'],
  ['randint', 'randint(min, max)', '整数乱数を返します。'],
  ['random_bytes', 'random_bytes(size)', 'セキュア乱数バイト列を返します。'],
  ['random_hex', 'random_hex(size)', 'セキュア乱数による HEX 文字列を返します。'],
  ['getrandom', 'getrandom(size)', '乱数を返します。'],
  ['uuid', 'uuid()', 'UUID を生成します。'],
  ['read_file', 'read_file(path)', 'ファイル全体を文字列として読み込みます。'],
  ['write_file', 'write_file(path, content)', '文字列をファイルへ上書き保存します。'],
  ['append_file', 'append_file(path, content)', '文字列をファイルへ追記します。'],
  ['remove_file', 'remove_file(path)', '通常ファイルを削除します。'],
  ['list_dir', 'list_dir(path[, wildcard])', 'ディレクトリ一覧を配列で返します。'],
  ['is_file_exist', 'is_file_exist(path)', '通常ファイルの存在を返します。'],
  ['is_dir_exist', 'is_dir_exist(path)', 'ディレクトリの存在を返します。'],
  ['mkdirp', 'mkdirp(path)', 'ディレクトリを再帰的に作成します。'],
  ['rmrf', 'rmrf(path)', 'ファイルまたはディレクトリを再帰的に削除します。'],
  ['chdir', 'chdir(path)', 'カレントディレクトリを変更します。'],
  ['getcwd', 'getcwd()', 'カレントディレクトリを返します。'],
  ['get_mime_type', 'get_mime_type(path)', '拡張子から MIME タイプを返します。'],
  ['get_extention_by_mime_type', 'get_extention_by_mime_type(mime)', 'MIME タイプに対応する拡張子を返します。'],
  ['get_pid', 'get_pid()', 'プロセス ID を返します。'],
  ['get_args', 'get_args()', 'スクリプト引数を配列で返します。'],
  ['get_env', 'get_env(name)', '環境変数を返します。'],
  ['get_env_all', 'get_env_all()', '全環境変数を JSON で返します。'],
  ['set_env', 'set_env(name, value)', '環境変数を設定します。'],
  ['split', 'split(string, delimiter)', '文字列を分割して配列を返します。'],
  ['join', 'join(array, delimiter)', '配列を文字列として結合します。'],
  ['array_sum', 'array_sum(array)', '配列要素の合計を返します。'],
  ['object_keys', 'object_keys(object)', 'オブジェクトのキー一覧を返します。'],
  ['object_items', 'object_items(object)', 'オブジェクトのキーと値の一覧を返します。'],
  ['has_key', 'has_key(object, key)', 'オブジェクトにキーがあるか返します。'],
  ['json_validate', 'json_validate(value, schema)', 'JSON Schema 検証を行います。'],
  ['json_validate_errors', 'json_validate_errors(value, schema)', 'JSON Schema 検証エラーを返します。'],
  ['json_checksum', 'json_checksum(value)', 'JSON のチェックサムを返します。'],
  ['include', 'include(path)', 'Poron ソースファイルを読み込みます。'],
  ['import', 'import(library)', '共有ライブラリをロードして C/C++ シンボルを呼び出せるようにします。'],
  ['system', 'system(command)', 'シェルコマンドを実行します。'],
  ['exec_r', 'exec_r(command)', 'コマンドを実行し標準出力を読み取ります。'],
  ['exec_w', 'exec_w(command, input)', 'コマンドへ入力を書き込みます。'],
  ['popen', 'popen(command)', '外部コマンドをパイプで実行します。'],
  ['assert', 'assert(condition[, message])', '条件が偽ならアサーションエラーにします。'],
  ['thread_start', 'thread_start(func, ...)', 'スレッドを開始します。'],
  ['thread_join', 'thread_join(thread)', 'スレッド終了を待ちます。'],
  ['thread_close', 'thread_close(thread)', 'スレッドを閉じます。'],
  ['thread_detach', 'thread_detach(thread)', 'スレッドをデタッチします。'],
  ['thread_is_done', 'thread_is_done(thread)', 'スレッド終了状態を返します。'],
  ['thread_error', 'thread_error(thread)', 'スレッドのエラーを返します。'],
  ['is_email_address', 'is_email_address(value)', 'メールアドレス形式を検証します。'],
  ['is_email_domain', 'is_email_domain(value)', 'メールドメイン形式を検証します。'],
  ['is_email_local_part', 'is_email_local_part(value)', 'メールローカル部形式を検証します。'],
  ['mem_stats', 'mem_stats()', 'メモリ統計を JSON で返します。'],
  ['mariadb_available', 'mariadb_available()', 'MariaDB クライアントが利用可能か返します。'],
  ['mariadb_escape', 'mariadb_escape(value)', 'MariaDB 用文字列をエスケープします。'],
  ['mariadb_error', 'mariadb_error()', 'MariaDB のエラーを返します。'],
  ['mariadb_last_insert_id', 'mariadb_last_insert_id()', 'MariaDB の最終 INSERT ID を返します。'],
  ['sizeof', 'sizeof(type)', 'データ型のサイズを返します。']
];

const CONSTRUCTORS = [
  ['DateTime', 'datetime', '現在時刻または指定文字列から日時オブジェクトを作成します。'],
  ['Socket', 'socket', 'TCP ソケットオブジェクトを作成します。'],
  ['HTTPStream', 'httpstream', 'HTTP/HTTPS 通信用オブジェクトを作成します。'],
  ['FTPStream', 'ftpstream', 'FTP/SFTP 通信用オブジェクトを作成します。'],
  ['IMAPStream', 'imapstream', 'IMAP 通信用オブジェクトを作成します。'],
  ['IMAPMailBoxList', 'imapmailboxlist', 'IMAP メールボックスリストを作成します。'],
  ['IMAPSearch', 'imapsearch', 'IMAP 検索オブジェクトを作成します。'],
  ['IMAPMail', 'imapmail', 'IMAP メールオブジェクトを作成します。'],
  ['POP3Stream', 'pop3stream', 'POP3 通信用オブジェクトを作成します。'],
  ['SMTPStream', 'smtpstream', 'SMTP 通信用オブジェクトを作成します。'],
  ['MariaDBClient', 'mariadbclient', 'MariaDB クライアントを作成します。'],
  ['Keys', 'strkeys', '連想配列オブジェクトを作成します。'],
  ['List', 'strlist', '順序付きリストオブジェクトを作成します。'],
  ['Sheet', 'strsheet', '表形式データオブジェクトを作成します。'],
  ['MIMEHeader', 'mimeheader', 'MIME ヘッダーオブジェクトを作成します。'],
  ['EmailParser', 'emailparser', 'メール解析オブジェクトを作成します。'],
  ['EmailComposer', 'emailcomposer', 'メール作成オブジェクトを作成します。']
];

const STRING_METHODS = [
  'upper', 'lower', 'trim', 'trimL', 'trimR', 'length', 'mblength', 'width',
  'substr', 'mbsubstr', 'byteAt', 'charAt', 'left', 'right', 'insert', 'compare', 'empty', 'clear',
  'gc', 'capacity', 'fixedLength', 'binaryLength', 'useAsBinary', 'useAsText',
  'isText', 'isBinary', 'c_str', 'toLong', 'toInt', 'toChar', 'toDouble',
  'evalText', 'search', 'searchCase', 'searchR', 'searchCaseR', 'searchChar',
  'searchCharR', 'replace', 'replaceCase', 'escapeJSON', 'unescapeJSON',
  'escapeHTML', 'unescapeHTML', 'escapeHTMLBackQuote', 'escapeXML', 'unescapeXML',
  'escapeSQLite3', 'escapeMySQL', 'escapeCommandParam', 'escapeQuote',
  'unescapeQuote', 'escapeCSV', 'unescapeCSV', 'escapeFileName', 'encodeURL',
  'decodeURL', 'encodeHEX', 'decodeHEX', 'decodeUU', 'encodeBASE64',
  'decodeBASE64', 'encodeQuotedPrintable', 'decodeQuotedPrintable', 'encodeMIME',
  'decodeMIME', 'md5', 'hmacMd5', 'cramMd5', 'sha1', 'hmacSha1', 'sha256',
  'hmacSha256', 'crypt', 'decrypt', 'reMatch', 'reSubst', 'reTrans', 'wcMatch',
  'isWcMatchAll', 'loadFile', 'loadFilePos', 'saveFile', 'saveFilePos',
  'strconv', 'changeWidth', 'detectCharSet', 'detectCharSetJP', 'changeReturnCode',
  'convertHTMLToPlain', 'convertPlainToHTML', 'convertHTMLtoMd', 'convertMdToHTML',
  'uniq', 'toMIDI', 'toQRCodePNG'
];
const ARRAY_METHODS = ['length', 'push', 'append', 'pop', 'shift', 'unshift', 'delete', 'concat'];
const OBJECT_METHODS = ['length', 'items', 'delete'];

const NAMESPACES = {
  JSON: {
    detail: 'JSON namespace',
    methods: {
      parse: 'JSON.parse(text) - JSON文字列を解析します。',
      stringify: 'JSON.stringify(value) - JSON文字列へ変換します。',
      sstringify: 'JSON.sstringify(value) - 整形したJSON文字列へ変換します。',
      validate: 'JSON.validate(value, schema) - JSON Schema検証を行います。',
      validateErrors: 'JSON.validateErrors(value, schema) - JSON Schema検証エラーを返します。',
      toPilcul: 'JSON.toPilcul(value) - PIL1バイナリへ変換します。',
      fromPilcul: 'JSON.fromPilcul(binary) - PIL1バイナリからJSONへ変換します。'
    }
  },
  Math: {
    detail: 'Math namespace',
    methods: {
      iabs: 'Math.iabs(x) - 整数の絶対値', abs: 'Math.abs(x) - 絶対値', fabs: 'Math.fabs(x) - 浮動小数点数の絶対値',
      floor: 'Math.floor(x) - 切り捨て', ceil: 'Math.ceil(x) - 切り上げ', round: 'Math.round(x) - 四捨五入',
      sqrt: 'Math.sqrt(x) - 平方根', hypot: 'Math.hypot(x, y) - 斜辺', pow: 'Math.pow(x, y) - 累乗',
      sin: 'Math.sin(x) - 正弦', cos: 'Math.cos(x) - 余弦', tan: 'Math.tan(x) - 正接',
      log: 'Math.log(x) - 自然対数', log10: 'Math.log10(x) - 常用対数', exp: 'Math.exp(x) - 指数',
      random: 'Math.random() - 0以上1未満の乱数', PI: 'Math.PI - 円周率（定数）', E: 'Math.E - ネイピア数（定数）'
    }
  },
  Tensor: {
    detail: 'Tensor namespace',
    methods: makeNameMap('tensor zeros ones shape add mul sub div pow maximum minimum eq ne lt le gt ge neg exp log sqrt abs floor ceil round clamp matmul relu sigmoid softmax tanh gelu silu log_softmax leaky_relu elu mish sum mean max min argmax argmin topk cat stack split slice select gather unsqueeze squeeze broadcast_to pad where masked_fill one_hot tril triu cumsum detach clone zeros_like ones_like full_like reshape transpose permute backward grad requires_grad to device gpu_available pin_memory is_pinned gpu_sync gpu_transfers')
  },
  NN: {
    detail: 'Neural-network namespace',
    methods: makeNameMap('Sequential Linear Conv1d Conv2d Conv3d MaxPool2d AvgPool1d AvgPool2d AdaptiveAvgPool1d AdaptiveAvgPool2d Flatten Dropout ReLU Sigmoid Tanh Softmax BatchNorm1d BatchNorm2d LayerNorm GroupNorm InstanceNorm1d InstanceNorm2d InstanceNorm3d Embedding RNN LSTM GRU MultiheadAttention TransformerEncoderLayer TransformerDecoderLayer RMSNorm sinusoidal_pe causal_mask sample_greedy sample_topk sample_topp forward parameters train eval to save load mse_loss cross_entropy autocast autocast_exit autocast_off is_autocast_enabled autocast_dtype ConstantPad2d ConvTranspose2d DistributedDataParallel Dropout2d ELU GELU LeakyReLU LogSoftmax MaxPool1d MaxPool3d Mish PReLU SiLU Swish Upsample bce_loss bce_with_logits_loss binary_cross_entropy binary_cross_entropy_with_logits freeze huber_loss init_constant init_kaiming_normal init_kaiming_uniform init_normal init_ones init_orthogonal init_uniform init_xavier_normal init_xavier_uniform init_zeros is_no_grad l1_loss load_state_dict named_parameters nll_loss no_grad no_grad_exit no_grad_off rmsnorm smooth_l1_loss state_dict unfreeze')
  },
  Optim: {
    detail: 'Optimizer namespace',
    methods: makeNameMap('SGD Adam AdamW RMSprop AdaGrad step set_lr get_lr StepLR ExponentialLR CosineAnnealingLR scheduler_step clip_grad_norm clip_grad_value GradScaler scaler_scale scaler_unscale scaler_update Adagrad EMA LinearLR OneCycleLR PolynomialLR ReduceLROnPlateau WarmupCosineLR ema_apply ema_restore ema_update')
  },
  Dataset: {
    detail: 'Dataset namespace',
    methods: makeNameMap('from_array len length get getitem shard')
  },
  DataLoader: {
    detail: 'DataLoader namespace',
    methods: makeNameMap('from_dataset len next reset close length')
  },
  Dist: {
    detail: 'Distributed learning namespace',
    methods: makeNameMap('init_process_group destroy_process_group is_initialized get_rank get_world_size barrier broadcast all_reduce')
  },
  plugin: {
    detail: 'Plugin namespace',
    methods: {
      load: 'plugin.load(name) - プラグインモジュールをロードします。',
      path: 'plugin.path() - プラグイン検索パスの一覧を返します。',
      paths: 'plugin.paths() - プラグイン検索パスの一覧を返します。'
    }
  },
  Np: {
    detail: 'NumPy-like namespace',
    methods: makeNameMap('array asarray ascontiguousarray zeros zeros_like ones ones_like empty empty_like full full_like arange linspace eye identity clone copy shape ndim size flatten ravel reshape transpose expand_dims squeeze concat concatenate stack hstack vstack split array_split where diag add subtract multiply divide floor_divide true_divide mod remainder fmod power pow matmul dot inner outer vdot equal not_equal less less_equal greater greater_equal logical_and logical_or logical_not negative abs fabs sign sqrt square cbrt exp exp2 expm1 log log2 log10 log1p sin cos tan arcsin arccos arctan arctan2 asin acos atan atan2 sinh cosh tanh arcsinh arccosh arctanh asinh acosh atanh ceil floor fix trunc rint round clip copysign hypot maximum minimum fmax fmin sum prod product mean std var median percentile amax amin max min argmax argmin all any allclose isclose isnan isinf isfinite count_nonzero sort argsort cumsum cumprod trace norm deg2rad rad2deg degrees radians rand randn randint random normal uniform seed pi e inf nan array_equal')
  }
};

function makeNameMap(names) {
  const out = {};
  for (const name of names.split(/\s+/).filter(Boolean)) out[name] = name;
  return out;
}

const KEYWORD_DOCS = {
  if: '`if (condition) { ... } else { ... }` - 条件分岐',
  else: '`else` / `else if` - if文の分岐',
  while: '`while (condition) { ... }` - 条件ループ',
  do: '`do { ... } while (condition);` - 後判定ループ',
  for: '`for (init; condition; update) { ... }` - カウンタループ',
  break: '`break;` - ループまたはswitchを抜けます。',
  continue: '`continue;` - ループの次の反復へ進みます。',
  return: '`return [expression];` - 関数から値を返します。',
  func: '`func name(args) { ... }` - Poronの関数宣言。`function` ではなく `func` を使います。',
  memo: '`memo func name(args) { ... }` - メモ化関数宣言。',
  var: '`var name [= value];` - 動的型の変数宣言。初期値省略時は `undefined` です。',
  const: '`const [type] name = value;` - 定数宣言。',
  typeof: '`typeof(value)` - 実行時の型タグを返します。数値は `"number"` です。',
  enum: '`enum Name { MEMBER, ... }` - 列挙型を宣言します。',
  switch: '`switch (value) { case x: ... default: ... }` - 値による分岐。',
  case: '`case value:` - switch内の分岐ラベル。',
  default: '`default:` - switch内の既定ラベル。',
  class: '`class` は予約語ですが、Poronではクラス宣言はサポートされません。',
  struct: '`struct` は予約語ですが、Poronでは構造体宣言はサポートされません。JSONを使います。',
  function: 'Poronでは `function` ではなく `func` を使います。',
  true: '真偽値 `true`。',
  false: '真偽値 `false`。',
  null: '値が存在しないことを表す `null`。',
  undefined: '未初期化・未定義を表す `undefined`。'
};

const TYPE_DOCS = {
  string: '文字列型。Stringクラスのメソッドを呼び出せます。',
  int: '整数型。内部では C の long 相当です。',
  float: '浮動小数点型。内部では C++ の double です。',
  number: '`number` は予約された型名です。宣言には `int` または `float` を使います。',
  bool: '真偽値型（`true` / `false`）。',
  array: '配列型。`length()`、`push()`、`pop()` などのメソッドがあります。',
  json: 'JSONオブジェクト型。構造体の代わりに使用します。',
  datetime: '日時オブジェクト型。`DateTime()` で作成します。',
  socket: 'TCPソケット型。`Socket()` で作成します。',
  httpstream: 'HTTP/HTTPS通信型。`HTTPStream()` で作成します。',
  ftpstream: 'FTP/SFTP通信型。`FTPStream()` で作成します。',
  strkeys: '連想配列型。`Keys()` で作成します。',
  strlist: '順序付きリスト型。`List()` で作成します。',
  strsheet: '表形式データ型。`Sheet()` で作成します。',
  mimeheader: 'MIMEヘッダー型。`MIMEHeader()` で作成します。',
  emailparser: 'メール解析型。`EmailParser()` で作成します。',
  emailcomposer: 'メール作成型。`EmailComposer()` で作成します。',
  imapstream: 'IMAP通信型。`IMAPStream()` で作成します。',
  imapmailboxlist: 'IMAPメールボックスリスト型。`IMAPMailBoxList()` で作成します。',
  imapsearch: 'IMAP検索型。`IMAPSearch()` で作成します。',
  imapmail: 'IMAPメール型。`IMAPMail()` で作成します。',
  pop3stream: 'POP3通信型。`POP3Stream()` で作成します。',
  smtpstream: 'SMTP通信型。`SMTPStream()` で作成します。',
  mariadbclient: 'MariaDBクライアント型。`MariaDBClient()` で作成します。'
};

const globalFunctionMap = new Map(GLOBAL_FUNCTIONS.map(x => [x[0], x]));
const constructorMap = new Map(CONSTRUCTORS.map(x => [x[0], x]));

function rangeFromPositions(startLine, startCharacter, endLine, endCharacter) {
  return {
    start: { line: startLine, character: startCharacter },
    end: { line: endLine, character: endCharacter }
  };
}

function diagnosticFromToken(token, message, severity) {
  return {
    range: rangeFromPositions(token.line, token.column, token.endLine, token.endColumn),
    severity: severity || LSP.DiagnosticSeverity.Error,
    source: 'poron',
    message
  };
}

function positionToOffset(text, position) {
  const targetLine = Math.max(0, position.line || 0);
  const targetChar = Math.max(0, position.character || 0);
  let line = 0;
  let offset = 0;
  while (line < targetLine && offset < text.length) {
    const next = text.indexOf('\n', offset);
    if (next < 0) return text.length;
    offset = next + 1;
    line++;
  }
  return Math.min(text.length, offset + targetChar);
}

function tokenize(text) {
  const tokens = [];
  const diagnostics = [];
  let i = 0;
  let line = 0;
  let column = 0;
  let lineStart = true;

  function peek(offset) {
    return text[i + (offset || 0)] || '';
  }
  function advance() {
    if (i >= text.length) return '';
    const ch = text[i++];
    if (ch === '\n') {
      line++;
      column = 0;
      lineStart = true;
    } else {
      column++;
    }
    return ch;
  }
  function addToken(kind, value, start, startLine, startColumn) {
    tokens.push({
      kind, value, start, end: i,
      line: startLine, column: startColumn,
      endLine: line, endColumn: column
    });
  }
  function addDiagnostic(message, startLine, startColumn, endLine, endColumn, severity) {
    diagnostics.push({
      range: rangeFromPositions(startLine, startColumn, endLine, endColumn),
      severity: severity || LSP.DiagnosticSeverity.Error,
      source: 'poron',
      message
    });
  }

  while (i < text.length) {
    const ch = peek(0);

    if (ch === ' ' || ch === '\t') {
      advance();
      continue;
    }
    if (ch === '\r' || ch === '\n') {
      if (ch === '\r') {
        advance();
        if (peek(0) === '\n') {
          i++;
        }
        line++;
        column = 0;
        lineStart = true;
      } else {
        advance();
      }
      continue;
    }

    if (ch === '#' && lineStart) {
      while (i < text.length && peek(0) !== '\n' && peek(0) !== '\r') advance();
      continue;
    }

    if (ch === '/' && peek(1) === '/') {
      while (i < text.length && peek(0) !== '\n' && peek(0) !== '\r') advance();
      lineStart = false;
      continue;
    }

    if (ch === '/' && peek(1) === '*') {
      const start = i;
      const startLine = line;
      const startColumn = column;
      advance(); advance();
      let closed = false;
      while (i < text.length) {
        if (peek(0) === '*' && peek(1) === '/') {
          advance(); advance();
          closed = true;
          break;
        }
        advance();
      }
      if (!closed) {
        addDiagnostic('Unterminated block comment', startLine, startColumn, line, column);
      }
      lineStart = false;
      continue;
    }

    lineStart = false;
    const start = i;
    const startLine = line;
    const startColumn = column;

    if (ch === '"' || ch === "'") {
      const quote = advance();
      let closed = false;
      while (i < text.length) {
        const c = peek(0);
        if (c === '\\') {
          advance();
          if (i < text.length) advance();
          continue;
        }
        if (c === quote) {
          advance();
          closed = true;
          break;
        }
        advance();
      }
      const value = text.slice(start, i);
      if (!closed) {
        addToken('unterminated-string', value, start, startLine, startColumn);
        addDiagnostic('Unterminated string literal', startLine, startColumn, line, column);
      } else {
        addToken('string', value, start, startLine, startColumn);
      }
      continue;
    }

    if (/[0-9]/.test(ch)) {
      if (ch === '0' && /[xX]/.test(peek(1))) {
        advance(); advance();
        while (/[0-9A-Fa-f]/.test(peek(0))) advance();
      } else if (ch === '0' && /[bB]/.test(peek(1))) {
        advance(); advance();
        while (/[01]/.test(peek(0))) advance();
      } else if (ch === '0' && /[oO]/.test(peek(1))) {
        advance(); advance();
        while (/[0-7]/.test(peek(0))) advance();
      } else {
        while (/[0-9.]/.test(peek(0))) advance();
        if (/[eE]/.test(peek(0))) {
          advance();
          if (/[+-]/.test(peek(0))) advance();
          while (/[0-9]/.test(peek(0))) advance();
        }
      }
      addToken('number', text.slice(start, i), start, startLine, startColumn);
      continue;
    }

    if (/[A-Za-z_]/.test(ch)) {
      while (/[A-Za-z0-9_]/.test(peek(0))) advance();
      const word = text.slice(start, i);
      let kind = 'identifier';
      if (RESERVED_TYPE_WORDS.has(word)) kind = 'type';
      else if (KEYWORD_SET.has(word) || LITERAL_WORDS.has(word)) kind = 'keyword';
      addToken(kind, word, start, startLine, startColumn);
      continue;
    }

    const three4 = text.substr(i, 4);
    const three3 = text.substr(i, 3);
    const two = text.substr(i, 2);
    let op = null;
    if (three4 === '>>>=') op = three4;
    else if (['<<=', '>>=', '>>>'].includes(three3)) op = three3;
    else if (['==', '!=', '<=', '>=', '<<', '>>', '&&', '||', '++', '--', '+=', '-=', '*=', '/=', '%=', '&=', '|=', '^='].includes(two)) op = two;
    else if ('{}[]();,.:?=!<>&|^~+-*/%'.includes(ch)) op = ch;

    if (op) {
      for (let n = 0; n < op.length; n++) advance();
      addToken('operator', op, start, startLine, startColumn);
      continue;
    }

    advance();
    addToken('invalid', ch, start, startLine, startColumn);
    addDiagnostic(`Unexpected character '${ch}'`, startLine, startColumn, line, column);
  }

  tokens.push({
    kind: 'eof', value: '<eof>', start: text.length, end: text.length,
    line, column, endLine: line, endColumn: column
  });
  return { tokens, diagnostics };
}

class ParseFailure extends Error {}

class Parser {
  constructor(tokens) {
    this.tokens = tokens;
    this.pos = 0;
    this.symbols = [];
    this.diagnostics = [];
  }

  peek(offset) {
    return this.tokens[Math.min(this.tokens.length - 1, this.pos + (offset || 0))];
  }
  previous() {
    return this.tokens[Math.max(0, this.pos - 1)];
  }
  eof() {
    return this.peek().kind === 'eof';
  }
  check(value) {
    return this.peek().value === value;
  }
  checkKind(kind) {
    return this.peek().kind === kind;
  }
  advance() {
    if (!this.eof()) this.pos++;
    return this.tokens[this.pos - 1];
  }
  match() {
    for (const value of arguments) {
      if (this.check(value)) {
        this.advance();
        return true;
      }
    }
    return false;
  }
  error(token, message) {
    this.diagnostics.push(diagnosticFromToken(token, message));
    throw new ParseFailure(message);
  }
  expected(message) {
    this.error(this.peek(), `Expected ${message}, but found ${this.describe(this.peek())}`);
  }
  describe(token) {
    if (token.kind === 'eof') return 'end of file';
    if (token.kind === 'unterminated-string') return 'an unterminated string';
    return `'${token.value}'`;
  }
  expect(value, message) {
    if (!this.match(value)) this.expected(message || `'${value}'`);
    return this.previous();
  }
  isIdentifierLike(token) {
    return token && (token.kind === 'identifier' || token.kind === 'type' || (token.kind === 'keyword' && ['var', 'array', 'length'].includes(token.value)));
  }
  expectIdentifier(what) {
    const token = this.peek();
    if (RESERVED_TYPE_WORDS.has(token.value)) {
      this.error(token, `Reserved type name '${token.value}' cannot be used as ${what || 'an identifier'}`);
    }
    if (token.kind !== 'identifier') this.expected(what || 'identifier');
    return this.advance();
  }
  isTypeStart() {
    return this.peek().kind === 'type' && this.peek().value !== 'number';
  }
  addSymbol(name, kind, token, detail, containerName) {
    if (!name || !token) return;
    this.symbols.push({
      name, kind, token, detail: detail || '', containerName: containerName || '',
      range: rangeFromPositions(token.line, token.column, token.endLine, token.endColumn)
    });
  }
  parse() {
    try {
      while (!this.eof()) {
        this.parseStatement();
      }
    } catch (error) {
      if (!(error instanceof ParseFailure)) throw error;
    }
    return { symbols: this.symbols, diagnostics: this.diagnostics };
  }

  parseStatement() {
    if (this.match('class')) {
      this.error(this.previous(), "'class' is a reserved keyword and class declarations are not supported");
    }
    if (this.match('struct')) {
      this.error(this.previous(), "'struct' is a reserved keyword and struct declarations are not supported");
    }
    if (this.check('number')) {
      this.error(this.peek(), "'number' is a reserved type name and cannot be used here");
    }
    if (this.match(';')) return { type: 'empty' };
    if (this.check('{')) {
      if (this.looksLikeObjectLiteral()) return this.parseExpressionStatement();
      return this.parseBlock();
    }
    if (this.match('if')) return this.parseIf();
    if (this.match('while')) return this.parseWhile();
    if (this.check('do')) return this.parseDoWhile();
    if (this.match('for')) return this.parseFor();
    if (this.match('switch')) return this.parseSwitch();
    if (this.match('enum')) return this.parseEnum(this.previous());
    if (this.match('memo')) {
      this.expect('func', "'func' after 'memo'");
      return this.parseFunctionDecl(null, true);
    }
    if (this.match('function')) {
      this.error(this.previous(), "Poron uses 'func' for function declarations, not 'function'");
    }
    if (this.match('func')) return this.parseFunctionDecl(null, false);

    if (this.isTypeStart() && this.peek(1).value === 'func') {
      const returnType = this.advance().value;
      this.advance();
      return this.parseFunctionDecl(returnType, false);
    }

    if (this.isTypeStart() || this.check('var') || this.check('const')) {
      return this.parseVarDecl();
    }
    if (this.match('return')) {
      let value = null;
      if (!this.check(';') && !this.check('}') && !this.eof()) value = this.parseExpression();
      this.match(';');
      return { type: 'return', value };
    }
    if (this.match('break')) {
      this.match(';');
      return { type: 'break' };
    }
    if (this.match('continue')) {
      this.match(';');
      return { type: 'continue' };
    }
    return this.parseExpressionStatement();
  }

  parseExpressionStatement() {
    const expr = this.parseExpression();
    this.match(';');
    return { type: 'expression-statement', expression: expr };
  }

  looksLikeObjectLiteral() {
    if (!this.check('{')) return false;
    const first = this.peek(1);
    const second = this.peek(2);
    if ((first.kind === 'string' || first.kind === 'identifier') && second.value === ':') return true;
    if (first.value === '}' && second.value === ';') return true;
    return false;
  }

  parseBlock() {
    this.expect('{', "'{' to start block");
    const statements = [];
    while (!this.check('}') && !this.eof()) {
      statements.push(this.parseStatement());
    }
    this.expect('}', "'}' to close block");
    return { type: 'block', statements };
  }

  parseIf() {
    this.expect('(', "'(' after 'if'");
    const condition = this.parseExpression();
    this.expect(')', "')' after if condition");
    const thenBranch = this.parseStatement();
    let elseBranch = null;
    if (this.match('else')) elseBranch = this.parseStatement();
    return { type: 'if', condition, thenBranch, elseBranch };
  }

  parseWhile() {
    this.expect('(', "'(' after 'while'");
    const condition = this.parseExpression();
    this.expect(')', "')' after while condition");
    const body = this.parseStatement();
    return { type: 'while', condition, body };
  }

  parseDoWhile() {
    this.expect('do', "'do'");
    const body = this.parseStatement();
    this.expect('while', "'while' after do body");
    this.expect('(', "'(' after 'while'");
    const condition = this.parseExpression();
    this.expect(')', "')' after do-while condition");
    this.match(';');
    return { type: 'do-while', condition, body };
  }

  parseFor() {
    this.expect('(', "'(' after 'for'");
    if (!this.check(';')) {
      if (this.isTypeStart() || this.check('var') || this.check('const')) this.parseVarDecl();
      else {
        this.parseExpression();
        this.expect(';', "';' after for-loop initializer");
      }
    } else {
      this.advance();
    }

    if (!this.check(';')) this.parseExpression();
    this.expect(';', "';' after for-loop condition");

    if (!this.check(')')) this.parseExpression();
    this.expect(')', "')' after for-loop update");
    const body = this.parseStatement();
    return { type: 'for', body };
  }

  parseEnum(enumToken) {
    const name = this.expectIdentifier("enum name after 'enum'");
    this.addSymbol(name.value, LSP.SymbolKind.Enum, name, 'enum');
    this.expect('{', "'{' after enum name");
    while (!this.check('}') && !this.eof()) {
      const member = this.expectIdentifier('enum member name');
      this.addSymbol(member.value, LSP.SymbolKind.EnumMember, member, `enum ${name.value}`, name.value);
      if (this.match('=')) this.parseRequiredExpression('enum member value after \'=\'');
      if (!this.match(',')) break;
    }
    this.expect('}', "'}' to close enum body");
    this.match(';');
    return { type: 'enum', name: name.value, token: enumToken };
  }

  parseSwitch() {
    this.expect('(', "'(' after 'switch'");
    this.parseExpression();
    this.expect(')', "')' after switch expression");
    this.expect('{', "'{' after switch expression");
    while (!this.check('}') && !this.eof()) {
      if (this.match('case')) {
        this.parseAssignment();
        this.expect(':', "':' after case value");
      } else if (this.match('default')) {
        this.expect(':', "':' after 'default'");
      } else {
        this.expected("'case' or 'default' in switch body");
      }
      while (!this.check('case') && !this.check('default') && !this.check('}') && !this.eof()) {
        this.parseStatement();
      }
    }
    this.expect('}', "'}' to close switch body");
    return { type: 'switch' };
  }

  parseVarDecl() {
    let isConst = false;
    let typeName = '';
    if (this.match('const')) isConst = true;
    if (this.isTypeStart()) {
      typeName = this.advance().value;
    } else if (!isConst) {
      this.expect('var', "'var', type name, or declaration");
    }

    const declarations = [];
    do {
      const name = this.expectIdentifier('variable name');
      const kind = isConst ? LSP.SymbolKind.Constant : LSP.SymbolKind.Variable;
      const detail = `${isConst ? 'const ' : ''}${typeName ? typeName + ' ' : ''}${name.value}`;
      this.addSymbol(name.value, kind, name, detail);
      let initializer = null;
      if (this.match('=')) initializer = this.parseRequiredExpression("expression after '='");
      declarations.push({ name: name.value, initializer });
    } while (this.match(','));

    this.expect(';', "';' after variable declaration");
    return { type: 'variable-declaration', declarations };
  }

  parseFunctionDecl(returnType, memoized) {
    const name = this.expectIdentifier("function name after 'func'");
    this.expect('(', "'(' after function name");
    const params = [];
    if (!this.check(')')) {
      do {
        let isConst = false;
        if (this.match('const')) isConst = true;
        let typeName = '';
        if (this.isTypeStart()) typeName = this.advance().value;
        const param = this.expectIdentifier('parameter name');
        const detail = `${isConst ? 'const ' : ''}${typeName ? typeName + ' ' : ''}${param.value}`;
        this.addSymbol(param.value, LSP.SymbolKind.Variable, param, detail, name.value);
        params.push(param.value);
      } while (this.match(','));
    }
    this.expect(')', "')' after function parameters");
    const detail = `${memoized ? 'memo ' : ''}${returnType ? returnType + ' ' : ''}func ${name.value}(${params.join(', ')})`;
    this.addSymbol(name.value, LSP.SymbolKind.Function, name, detail);
    const body = this.parseBlock();
    return { type: 'function', name: name.value, params, body };
  }

  parseRequiredExpression(what) {
    if (this.isExpressionEnd(this.peek())) this.expected(what || 'expression');
    return this.parseAssignment();
  }

  parseExpression() {
    let left = this.parseAssignment();
    while (this.match(',')) {
      const right = this.parseAssignment();
      left = { type: 'comma', left, right };
    }
    return left;
  }

  parseAssignment() {
    const left = this.parseTernary();
    if (this.match('=', '+=', '-=', '*=', '/=', '%=', '&=', '|=', '^=', '<<=', '>>=', '>>>=')) {
      const op = this.previous();
      if (this.isExpressionEnd(this.peek())) this.expected(`expression after '${op.value}'`);
      const right = this.parseAssignment();
      return { type: 'assignment', operator: op.value, left, right };
    }
    return left;
  }

  parseTernary() {
    let condition = this.parseOr();
    if (this.match('?')) {
      const thenExpr = this.parseTernary();
      this.expect(':', "':' in conditional (ternary) expression");
      const elseExpr = this.parseTernary();
      condition = { type: 'ternary', condition, thenExpr, elseExpr };
    }
    return condition;
  }

  parseBinary(next, operators) {
    let left = this[next]();
    while (operators.includes(this.peek().value)) {
      const operator = this.advance().value;
      const right = this[next]();
      left = { type: 'binary', operator, left, right };
    }
    return left;
  }
  parseOr() { return this.parseBinary('parseAnd', ['||']); }
  parseAnd() { return this.parseBinary('parseBitOr', ['&&']); }
  parseBitOr() { return this.parseBinary('parseBitXor', ['|']); }
  parseBitXor() { return this.parseBinary('parseBitAnd', ['^']); }
  parseBitAnd() { return this.parseBinary('parseEquality', ['&']); }
  parseEquality() { return this.parseBinary('parseComparison', ['==', '!=']); }
  parseComparison() { return this.parseBinary('parseShift', ['<', '>', '<=', '>=']); }
  parseShift() { return this.parseBinary('parseTerm', ['<<', '>>', '>>>']); }
  parseTerm() { return this.parseBinary('parseFactor', ['+', '-']); }
  parseFactor() { return this.parseBinary('parseUnary', ['*', '/', '%']); }

  parseUnary() {
    if (this.match('++', '--', '+', '-', '!', '~')) {
      const operator = this.previous().value;
      const argument = this.parseUnary();
      return { type: 'unary', operator, argument };
    }
    if (this.match('typeof')) {
      const argument = this.parseUnary();
      return { type: 'unary', operator: 'typeof', argument };
    }
    return this.parsePostfix();
  }

  parsePostfix() {
    let left = this.parsePrimary();
    while (true) {
      if (this.match('++', '--')) {
        left = { type: 'postfix', operator: this.previous().value, expression: left };
      } else if (this.match('[')) {
        const index = this.parseExpression();
        this.expect(']', "']' after index expression");
        left = { type: 'index', object: left, index };
      } else if (this.match('.')) {
        const memberToken = this.peek();
        if (!this.isIdentifierLike(memberToken) && memberToken.kind !== 'keyword') {
          this.expected("member name after '.'");
        }
        const member = this.advance().value;
        if (this.match('(')) {
          const args = this.parseArguments(')');
          left = { type: 'method-call', object: left, member, args };
        } else {
          left = { type: 'member', object: left, member };
        }
      } else if (this.match('(')) {
        const args = this.parseArguments(')');
        left = { type: 'call', callee: left, args };
      } else {
        break;
      }
    }
    return left;
  }

  parseArguments(close) {
    const args = [];
    if (!this.check(close)) {
      do {
        args.push(this.parseAssignment());
      } while (this.match(','));
    }
    this.expect(close, `'${close}' after arguments`);
    return args;
  }

  parsePrimary() {
    const token = this.peek();
    if (this.matchKindValue('number')) return { type: 'number', token };
    if (this.matchKindValue('string')) {
      while (this.peek().kind === 'string') this.advance();
      return { type: 'string', token };
    }
    if (this.match('true', 'false', 'null', 'undefined')) return { type: 'literal', value: this.previous().value, token };
    if (this.check('func')) this.error(token, 'Functions cannot be assigned to variables or used as expressions');
    if (this.check('number')) this.error(token, "'number' is a reserved type name and cannot be used here");

    if (token.kind === 'identifier' || token.kind === 'type') {
      this.advance();
      return { type: 'identifier', name: token.value, token };
    }

    if (this.match('(')) {
      const expr = this.parseExpression();
      this.expect(')', "')' after expression");
      return expr;
    }

    if (this.match('[')) {
      const elements = [];
      if (!this.check(']')) {
        do {
          elements.push(this.parseAssignment());
        } while (this.match(',') && !this.check(']'));
      }
      this.expect(']', "']' after array elements");
      return { type: 'array', elements };
    }

    if (this.match('{')) {
      const properties = [];
      if (!this.check('}')) {
        do {
          const keyToken = this.peek();
          if (keyToken.kind !== 'string' && keyToken.kind !== 'identifier') {
            this.expected('object literal key');
          }
          this.advance();
          this.expect(':', "':' after object literal key");
          const value = this.parseAssignment();
          properties.push({ key: keyToken.value, value });
        } while (this.match(',') && !this.check('}'));
      }
      this.expect('}', "'}' to close object literal");
      return { type: 'object', properties };
    }

    if (!this.isExpressionEnd(token)) {
      this.error(token, `Unexpected token ${this.describe(token)}`);
    }
    return { type: 'null', token };
  }

  matchKindValue(kind) {
    if (this.peek().kind === kind) {
      this.advance();
      return true;
    }
    return false;
  }

  isExpressionEnd(token) {
    return token.kind === 'eof' || [';', ',', ')', ']', '}', ':'].includes(token.value);
  }
}

function analyzeText(text) {
  const lexical = tokenize(text);
  const parser = new Parser(lexical.tokens);
  const parsed = parser.parse();
  return {
    tokens: lexical.tokens,
    symbols: parsed.symbols,
    diagnostics: lexical.diagnostics.concat(parsed.diagnostics)
  };
}

function rangeForToken(token) {
  return rangeFromPositions(token.line, token.column, token.endLine, token.endColumn);
}

function locationForToken(uri, token) {
  return { uri, range: rangeForToken(token) };
}

function tokenAtOffset(tokens, offset) {
  let best = null;
  for (const token of tokens) {
    if (token.kind === 'eof') continue;
    if (token.start <= offset && offset <= token.end) {
      best = token;
      break;
    }
    if (token.start > offset) break;
  }
  return best;
}

function tokenIndexAtOffset(tokens, offset) {
  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i];
    if (token.kind !== 'eof' && token.start <= offset && offset <= token.end) return i;
    if (token.start > offset) break;
  }
  return -1;
}

function completionItem(label, kind, detail, documentation, insertText) {
  const item = { label, kind, detail: detail || '', documentation: documentation || detail || '' };
  if (insertText) {
    item.insertText = insertText;
    item.insertTextFormat = 2;
  }
  return item;
}

function buildGlobalCompletionItems(symbols) {
  const items = [];
  const completableKeywords = KEYWORDS.filter(keyword => !['class', 'struct', 'function'].includes(keyword));
  for (const keyword of completableKeywords.concat(['true', 'false', 'null', 'undefined'])) {
    items.push(completionItem(keyword, LSP.CompletionItemKind.Keyword, 'Poron keyword', KEYWORD_DOCS[keyword]));
  }
  for (const type of TYPE_WORDS.concat(['number'])) {
    items.push(completionItem(type, LSP.CompletionItemKind.Class, 'Poron type', TYPE_DOCS[type]));
  }
  for (const [name, detail] of CONSTANT_ITEMS) {
    items.push(completionItem(name, LSP.CompletionItemKind.Constant, 'Poron built-in constant', detail));
  }
  for (const [name, signature, doc] of GLOBAL_FUNCTIONS) {
    items.push(completionItem(name, LSP.CompletionItemKind.Function, signature, doc, `${name}($0)`));
  }
  for (const [name, type, doc] of CONSTRUCTORS) {
    items.push(completionItem(name, LSP.CompletionItemKind.Constructor, `${type} constructor`, doc, `${name}($0)`));
  }
  for (const ns of Object.keys(NAMESPACES)) {
    items.push(completionItem(ns, LSP.CompletionItemKind.Module, NAMESPACES[ns].detail, NAMESPACES[ns].detail));
  }
  const seen = new Set();
  for (const symbol of symbols || []) {
    if (seen.has(symbol.name)) continue;
    seen.add(symbol.name);
    const kind = symbol.kind === LSP.SymbolKind.Function ? LSP.CompletionItemKind.Function :
      symbol.kind === LSP.SymbolKind.Constant ? LSP.CompletionItemKind.Constant :
      symbol.kind === LSP.SymbolKind.Enum ? LSP.CompletionItemKind.Enum :
      symbol.kind === LSP.SymbolKind.EnumMember ? LSP.CompletionItemKind.EnumMember :
      LSP.CompletionItemKind.Variable;
    items.push(completionItem(symbol.name, kind, symbol.detail || 'user-defined symbol'));
  }
  return items;
}

function buildMemberCompletionItems(receiver) {
  const items = [];
  if (receiver && NAMESPACES[receiver]) {
    for (const name of Object.keys(NAMESPACES[receiver].methods).sort()) {
      items.push(completionItem(name, LSP.CompletionItemKind.Method, `${receiver}.${name}`, NAMESPACES[receiver].methods[name], `${name}($0)`));
    }
    return items;
  }
  const groups = [
    ['string method', STRING_METHODS],
    ['array method', ARRAY_METHODS],
    ['object method', OBJECT_METHODS]
  ];
  for (const [detail, methods] of groups) {
    for (const name of methods) {
      items.push(completionItem(name, LSP.CompletionItemKind.Method, detail, detail, `${name}($0)`));
    }
  }
  for (const ns of Object.keys(NAMESPACES)) {
    for (const name of Object.keys(NAMESPACES[ns].methods).sort()) {
      items.push(completionItem(name, LSP.CompletionItemKind.Method, `${ns}.${name}`, NAMESPACES[ns].methods[name], `${name}($0)`));
    }
  }
  return items;
}

function markdownCodeBlock(code) {
  return '```poron\n' + code + '\n```';
}

function hoverForWord(analysis, token, tokens, index) {
  if (!token) return null;
  const word = token.value;
  let markdown = '';

  if (token.kind === 'type') {
    markdown = `**${word}**\n\n${TYPE_DOCS[word] || 'Poron type'}`;
  } else if (token.kind === 'keyword') {
    markdown = `**${word}**\n\n${KEYWORD_DOCS[word] || 'Poron keyword'}`;
  } else if (token.kind === 'number') {
    markdown = `**${word}**\n\n数値リテラル。16進数 \`0x\`、2進数 \`0b\`、8進数 \`0o\` も使用できます。`;
  } else if (token.kind === 'string') {
    markdown = '文字列リテラル。隣接した文字列リテラルは C と同様に連結されます。';
  } else if (token.kind === 'identifier') {
    if (index > 1 && tokens[index - 1].value === '.') {
      const receiver = tokens[index - 2] && tokens[index - 2].value;
      if (NAMESPACES[receiver] && NAMESPACES[receiver].methods[word]) {
        markdown = markdownCodeBlock(`${receiver}.${word}(...)`) + `\n${NAMESPACES[receiver].methods[word]}`;
      } else if (STRING_METHODS.includes(word)) {
        markdown = markdownCodeBlock(`value.${word}(...)`) + '\nString メソッド。';
      } else if (ARRAY_METHODS.includes(word)) {
        markdown = markdownCodeBlock(`array.${word}(...)`) + '\nArray メソッド。';
      } else if (OBJECT_METHODS.includes(word)) {
        markdown = markdownCodeBlock(`object.${word}(...)`) + '\n連想配列メソッド。';
      }
    }
    if (!markdown) {
      const symbol = analysis.symbols.find(s => s.name === word);
      if (symbol) {
        markdown = markdownCodeBlock(symbol.detail || symbol.name) + `\nPoronで定義されたシンボル。`;
      } else if (globalFunctionMap.has(word)) {
        const item = globalFunctionMap.get(word);
        markdown = markdownCodeBlock(item[1]) + `\n${item[2]}`;
      } else if (constructorMap.has(word)) {
        const item = constructorMap.get(word);
        markdown = markdownCodeBlock(`${word}(...)`) + `\n${item[2]}`;
      } else if (CONSTANT_ITEMS.some(x => x[0] === word)) {
        markdown = `**${word}**\n\n${CONSTANT_ITEMS.find(x => x[0] === word)[1]}`;
      } else if (NAMESPACES[word]) {
        markdown = `**${word}**\n\n${NAMESPACES[word].detail}`;
      }
    }
  }

  if (!markdown) return null;
  return { contents: { kind: 'markdown', value: markdown }, range: rangeForToken(token) };
}

function uriToPath(uri) {
  if (!uri || !uri.startsWith('file:')) return null;
  try {
    return nodeUrl.fileURLToPath(uri);
  } catch (_) {
    return null;
  }
}

function pathToUri(filePath) {
  return nodeUrl.pathToFileURL(filePath).href;
}

function decodeUriPath(uri) {
  return uriToPath(uri) || uri;
}

/*
 * Extract #include directives the same way the Poron preprocessor does
 * (poron_preprocess_source in poron_parser.cc): leading spaces/tabs are
 * allowed, the directive name must be followed by whitespace or end of
 * line, the path is double-quoted, and #if 0 / #if 1 / #endif blocks
 * control whether an include is active. The runtime include() function
 * is dynamic and intentionally not resolved here.
 */
function extractIncludes(text) {
  const includes = [];
  const conditionStack = [];
  let active = true;
  const lines = String(text).split(/\r\n|\r|\n/);
  for (let line = 0; line < lines.length; line++) {
    const match = /^[ \t]*#(if|endif|include)(?=$|[ \t\r])(.*)$/.exec(lines[line]);
    if (!match) continue;
    const directive = match[1];
    const rest = match[2].replace(/^[ \t]+/, '');
    if (directive === 'if') {
      const value = rest.replace(/[ \t\r]+$/, '');
      if (value === '0' || value === '1') {
        conditionStack.push(active);
        active = active && value === '1';
      }
    } else if (directive === 'endif') {
      if (conditionStack.length) active = conditionStack.pop();
    } else if (active && rest.startsWith('"')) {
      const close = rest.indexOf('"', 1);
      if (close > 1) includes.push({ path: rest.slice(1, close), line });
    }
  }
  return includes;
}

function resolveIncludePath(rawPath, includingFilePath) {
  if (path.isAbsolute(rawPath)) return path.normalize(rawPath);
  return path.resolve(path.dirname(includingFilePath), rawPath);
}

/* Cache of included-file analyses, keyed by absolute path. Disk entries
 * are validated by mtime+size; open-document entries by exact text. */
const includedAnalysisCache = new Map();
const MAX_INCLUDE_DEPTH = 32;

function analysisForIncludedFile(filePath, openTextByPath) {
  if (openTextByPath.has(filePath)) {
    const text = openTextByPath.get(filePath);
    const cached = includedAnalysisCache.get(filePath);
    if (cached && cached.text === text) return cached;
    const entry = { text, analysis: analyzeText(text) };
    includedAnalysisCache.set(filePath, entry);
    return entry;
  }
  let stat;
  try {
    stat = fs.statSync(filePath);
    if (!stat.isFile()) return null;
  } catch (_) {
    return null;
  }
  const cached = includedAnalysisCache.get(filePath);
  if (cached && cached.mtimeMs === stat.mtimeMs && cached.size === stat.size) {
    return cached;
  }
  let text;
  try {
    text = fs.readFileSync(filePath, 'utf8');
  } catch (_) {
    return null;
  }
  const entry = {
    text,
    analysis: analyzeText(text),
    mtimeMs: stat.mtimeMs,
    size: stat.size
  };
  includedAnalysisCache.set(filePath, entry);
  return entry;
}

/*
 * Collect every file reachable from the open document through #include,
 * following nested includes relative to each including file. Cycles and
 * missing files are skipped; open (possibly unsaved) documents override
 * the on-disk content of the same path. Returns entries of
 * { uri, filePath, text, analysis } excluding the root document itself.
 */
function collectIncludeGraph(rootUri) {
  const rootDoc = documents.get(rootUri);
  const rootPath = uriToPath(rootUri);
  if (!rootDoc || !rootPath) return [];
  const openTextByPath = new Map();
  for (const [uri, doc] of documents) {
    const filePath = uriToPath(uri);
    if (filePath) openTextByPath.set(path.resolve(filePath), doc.text);
  }
  const visited = new Set([path.resolve(rootPath)]);
  const result = [];
  const queue = [{ filePath: path.resolve(rootPath), text: rootDoc.text, depth: 0 }];
  while (queue.length) {
    const current = queue.shift();
    if (current.depth >= MAX_INCLUDE_DEPTH) continue;
    for (const include of extractIncludes(current.text)) {
      const resolved = resolveIncludePath(include.path, current.filePath);
      if (visited.has(resolved)) continue;
      visited.add(resolved);
      const entry = analysisForIncludedFile(resolved, openTextByPath);
      if (!entry) continue;
      const item = {
        uri: pathToUri(resolved),
        filePath: resolved,
        text: entry.text,
        analysis: entry.analysis
      };
      result.push(item);
      queue.push({ filePath: resolved, text: entry.text, depth: current.depth + 1 });
    }
  }
  return result;
}

/*
 * Parse `poron --check` stderr. The real parser reports errors as
 *   Error: <msg> in '<file>' (line N, column M)
 *   Error: <msg> in '<file>' (line N)
 *   Error: <msg> (line N)              (no file: the checked file itself)
 * followed by indented context lines (source excerpt and caret), which
 * are ignored. Returns a Map of file URI to LSP diagnostics.
 * tempFilePath, when given, is the temporary copy of mainFilePath that
 * was actually checked; its diagnostics map back to mainFilePath.
 */
function parseCheckDiagnostics(stderrText, mainFilePath, tempFilePath) {
  const byUri = new Map();
  const mainDir = path.dirname(mainFilePath);
  for (const rawLine of String(stderrText).split(/\r\n|\r|\n/)) {
    if (!rawLine || /^\s/.test(rawLine)) continue;
    let match = /^(.*) in '(.+)' \(line (\d+)(?:, column (\d+))?\)$/.exec(rawLine);
    let message;
    let file = null;
    let line;
    let column;
    if (match) {
      message = match[1];
      file = match[2];
      line = parseInt(match[3], 10);
      column = match[4] ? parseInt(match[4], 10) : 0;
    } else if ((match = /^(.*) \(line (\d+)(?:, column (\d+))?\)$/.exec(rawLine))) {
      message = match[1];
      line = parseInt(match[2], 10);
      column = match[3] ? parseInt(match[3], 10) : 0;
    } else if ((match = /^(.*) in '(.+)'$/.exec(rawLine))) {
      message = match[1];
      file = match[2];
      line = 1;
      column = 0;
    } else {
      continue;
    }
    let resolved;
    if (!file || (tempFilePath && path.resolve(file) === path.resolve(tempFilePath))) {
      resolved = mainFilePath;
    } else if (path.isAbsolute(file)) {
      resolved = path.normalize(file);
    } else {
      resolved = path.resolve(mainDir, file);
    }
    const startLine = Math.max(0, line - 1);
    const startCharacter = column > 0 ? column - 1 : 0;
    const diagnostic = {
      range: rangeFromPositions(startLine, startCharacter, startLine, startCharacter + 1),
      severity: LSP.DiagnosticSeverity.Error,
      source: 'poron',
      message
    };
    const uri = pathToUri(resolved);
    if (!byUri.has(uri)) byUri.set(uri, []);
    byUri.get(uri).push(diagnostic);
  }
  return byUri;
}

const documents = new Map();
const analysisCache = new Map();
const validateTimers = new Map();
let maxNumberOfProblems = 100;
let traceLevel = 'off';
/* Path to the poron executable for --check diagnostics; '' means look
 * up `poron` on PATH. When it cannot be run, diagnostics fall back to
 * the built-in JavaScript parser. */
let executablePath = '';
const checkRuns = new Map();
const checkPublishedUris = new Map();
let checkSequence = 0;
let inputBuffer = Buffer.alloc(0);
let shutdownRequested = false;

function trace(message, verboseOnly) {
  if (traceLevel === 'off') return;
  if (verboseOnly && traceLevel !== 'verbose') return;
  process.stderr.write(`[poron-lsp] ${message}\n`);
}

function sendMessage(message) {
  const json = JSON.stringify(message);
  const payload = Buffer.from(json, 'utf8');
  process.stdout.write(`Content-Length: ${payload.length}\r\n\r\n`);
  process.stdout.write(payload);
  trace(`sent ${message.method || ('response ' + message.id)}`, true);
}

function sendResponse(id, result) {
  sendMessage({ jsonrpc: '2.0', id, result: result === undefined ? null : result });
}

function sendErrorResponse(id, code, message) {
  sendMessage({ jsonrpc: '2.0', id, error: { code, message } });
}

function sendNotification(method, params) {
  sendMessage({ jsonrpc: '2.0', method, params });
}

function getAnalysis(uri) {
  const doc = documents.get(uri);
  if (!doc) return analyzeText('');
  const cached = analysisCache.get(uri);
  if (cached && cached.version === doc.version && cached.text === doc.text) return cached.analysis;
  const analysis = analyzeText(doc.text);
  analysisCache.set(uri, { version: doc.version, text: doc.text, analysis });
  return analysis;
}

function publishDiagnostics(uri, diagnostics) {
  sendNotification('textDocument/publishDiagnostics', {
    uri,
    diagnostics: diagnostics.slice(0, maxNumberOfProblems)
  });
}

/* Publish check results for a root document and clear diagnostics that a
 * previous run published on other (included) files but this run did not. */
function publishCheckDiagnostics(rootUri, byUri) {
  const previous = checkPublishedUris.get(rootUri) || new Set();
  const current = new Set(byUri.keys());
  for (const uri of previous) {
    if (!current.has(uri)) publishDiagnostics(uri, []);
  }
  for (const [uri, diagnostics] of byUri) publishDiagnostics(uri, diagnostics);
  if (!current.has(rootUri)) publishDiagnostics(rootUri, []);
  checkPublishedUris.set(rootUri, current);
}

function fallbackToJsDiagnostics(uri, jsDiagnostics) {
  publishCheckDiagnostics(uri, new Map([[uri, jsDiagnostics]]));
}

/*
 * Run `poron --check` for the document's current buffer text. When the
 * buffer differs from disk, a temporary copy is written next to the
 * original file so relative #include resolution behaves exactly as it
 * would for the real file; diagnostics naming the temp file are mapped
 * back. Superseded runs are killed and their results ignored. Any
 * failure to run the executable falls back silently to the JavaScript
 * parser diagnostics.
 */
function runPoronCheck(uri, doc, filePath, jsDiagnostics) {
  const sequence = ++checkSequence;
  const previous = checkRuns.get(uri);
  if (previous && previous.child) previous.child.kill();
  const run = { sequence, child: null };
  checkRuns.set(uri, run);

  const dir = path.dirname(filePath);
  let checkPath = filePath;
  let tempPath = null;
  let diskText = null;
  try {
    diskText = fs.readFileSync(filePath, 'utf8');
  } catch (_) {
    diskText = null;
  }
  if (diskText !== doc.text) {
    tempPath = path.join(
      dir,
      `.poron-check-${process.pid}-${sequence}-${path.basename(filePath)}`
    );
    try {
      fs.writeFileSync(tempPath, doc.text);
      checkPath = tempPath;
    } catch (_) {
      /* Directory not writable: cannot check the unsaved buffer. */
      fallbackToJsDiagnostics(uri, jsDiagnostics);
      return;
    }
  }

  const executable = executablePath || 'poron';
  let child;
  try {
    child = childProcess.spawn(executable, ['--check', checkPath], {
      cwd: dir,
      stdio: ['ignore', 'pipe', 'pipe']
    });
  } catch (_) {
    if (tempPath) fs.unlink(tempPath, () => {});
    fallbackToJsDiagnostics(uri, jsDiagnostics);
    return;
  }
  run.child = child;
  let stderr = '';
  let settled = false;
  const timer = setTimeout(() => child.kill(), 10000);
  if (timer.unref) timer.unref();
  child.stderr.on('data', chunk => {
    if (stderr.length < 1024 * 1024) stderr += chunk.toString('utf8');
  });
  child.stdout.on('data', () => {});
  function finish(spawnFailed, exitCode) {
    if (settled) return;
    settled = true;
    clearTimeout(timer);
    if (tempPath) fs.unlink(tempPath, () => {});
    if (checkRuns.get(uri) === run) checkRuns.delete(uri);
    if (run.sequence !== checkSequenceFor(uri, run)) return;
    const current = documents.get(uri);
    if (!current || current.text !== doc.text) return;
    if (spawnFailed) {
      fallbackToJsDiagnostics(uri, jsDiagnostics);
      return;
    }
    const byUri = parseCheckDiagnostics(stderr, filePath, tempPath);
    if (exitCode !== 0 && byUri.size === 0) {
      /* The executable ran but produced nothing we can attribute to a
       * source location (for example an old poron without --check). */
      fallbackToJsDiagnostics(uri, jsDiagnostics);
      return;
    }
    publishCheckDiagnostics(uri, byUri);
  }
  child.on('error', () => finish(true, null));
  child.on('close', code => finish(false, code));
}

function checkSequenceFor(uri, run) {
  const current = checkRuns.get(uri);
  return current ? current.sequence : run.sequence;
}

function validateDocument(uri) {
  const doc = documents.get(uri);
  if (!doc) return;
  const analysis = getAnalysis(uri);
  const jsDiagnostics = analysis.diagnostics.slice(0, maxNumberOfProblems);
  const filePath = uriToPath(uri);
  if (!filePath) {
    publishDiagnostics(uri, jsDiagnostics);
    return;
  }
  runPoronCheck(uri, doc, filePath, jsDiagnostics);
}

function scheduleValidation(uri) {
  if (validateTimers.has(uri)) clearTimeout(validateTimers.get(uri));
  validateTimers.set(uri, setTimeout(() => {
    validateTimers.delete(uri);
    validateDocument(uri);
  }, 120));
}

function completionForPosition(uri, position) {
  const doc = documents.get(uri);
  const analysis = getAnalysis(uri);
  if (!doc) return { isIncomplete: false, items: [] };
  const offset = positionToOffset(doc.text, position);
  const before = doc.text.slice(0, offset);
  const prefixMatch = before.match(/[A-Za-z_][A-Za-z0-9_]*$/);
  const prefixLength = prefixMatch ? prefixMatch[0].length : 0;
  const beforePrefix = before.slice(0, before.length - prefixLength);
  const memberCompletion = /\.\s*$/.test(beforePrefix);
  let receiver = null;
  if (memberCompletion) {
    const receiverMatch = beforePrefix.match(/([A-Za-z_][A-Za-z0-9_]*)\s*\.\s*$/);
    receiver = receiverMatch ? receiverMatch[1] : null;
  }
  let symbols = analysis.symbols;
  if (!memberCompletion) {
    for (const entry of collectIncludeGraph(uri)) {
      symbols = symbols.concat(entry.analysis.symbols);
    }
  }
  return {
    isIncomplete: false,
    items: memberCompletion ? buildMemberCompletionItems(receiver) : buildGlobalCompletionItems(symbols)
  };
}

function hoverForPosition(uri, position) {
  const doc = documents.get(uri);
  if (!doc) return null;
  const analysis = getAnalysis(uri);
  const offset = positionToOffset(doc.text, position);
  const index = tokenIndexAtOffset(analysis.tokens, offset);
  if (index < 0) return null;
  let symbols = analysis.symbols;
  for (const entry of collectIncludeGraph(uri)) {
    symbols = symbols.concat(entry.analysis.symbols);
  }
  return hoverForWord({ symbols }, analysis.tokens[index], analysis.tokens, index);
}

function definitionsForPosition(uri, position) {
  const doc = documents.get(uri);
  if (!doc) return null;
  const analysis = getAnalysis(uri);
  const offset = positionToOffset(doc.text, position);
  const token = tokenAtOffset(analysis.tokens, offset);
  if (!token || (token.kind !== 'identifier' && token.kind !== 'type')) return null;
  const locations = analysis.symbols
    .filter(symbol => symbol.name === token.value)
    .map(symbol => locationForToken(uri, symbol.token));
  for (const entry of collectIncludeGraph(uri)) {
    for (const symbol of entry.analysis.symbols) {
      if (symbol.name === token.value) {
        locations.push(locationForToken(entry.uri, symbol.token));
      }
    }
  }
  return locations.length ? locations : null;
}

function referencesForPosition(uri, position, includeDeclaration) {
  const doc = documents.get(uri);
  if (!doc) return [];
  const analysis = getAnalysis(uri);
  const offset = positionToOffset(doc.text, position);
  const token = tokenAtOffset(analysis.tokens, offset);
  if (!token || (token.kind !== 'identifier' && token.kind !== 'type')) return [];
  const result = [];
  const files = [{ uri, analysis }].concat(
    collectIncludeGraph(uri).map(entry => ({ uri: entry.uri, analysis: entry.analysis }))
  );
  for (const file of files) {
    for (const candidate of file.analysis.tokens) {
      if (candidate.value === token.value && (candidate.kind === 'identifier' || candidate.kind === 'type')) {
        const isDecl = file.analysis.symbols.some(symbol => symbol.token === candidate);
        if (isDecl && !includeDeclaration) continue;
        result.push(locationForToken(file.uri, candidate));
      }
    }
  }
  return result;
}

function documentSymbols(uri) {
  const analysis = getAnalysis(uri);
  return analysis.symbols.map(symbol => ({
    name: symbol.name,
    kind: symbol.kind,
    location: locationForToken(uri, symbol.token),
    containerName: symbol.containerName || undefined,
    deprecated: false
  }));
}

function handleRequest(message) {
  const method = message.method;
  const params = message.params || {};
  switch (method) {
    case 'initialize': {
      const init = params.initializationOptions || {};
      if (typeof init.maxNumberOfProblems === 'number') maxNumberOfProblems = init.maxNumberOfProblems;
      if (typeof init.trace === 'string') traceLevel = init.trace;
      if (typeof init.executablePath === 'string') executablePath = init.executablePath;
      sendResponse(message.id, {
        capabilities: {
          textDocumentSync: {
            openClose: true,
            change: LSP.TextDocumentSyncKind.Full,
            save: { includeText: false }
          },
          completionProvider: {
            resolveProvider: false,
            triggerCharacters: ['.', '"', "'"]
          },
          hoverProvider: true,
          definitionProvider: true,
          referencesProvider: true,
          documentSymbolProvider: true
        },
        serverInfo: { name: 'poron-lsp', version: '0.1.0' }
      });
      return;
    }
    case 'shutdown':
      shutdownRequested = true;
      sendResponse(message.id, null);
      return;
    case 'textDocument/completion':
      sendResponse(message.id, completionForPosition(params.textDocument && params.textDocument.uri, params.position || { line: 0, character: 0 }));
      return;
    case 'textDocument/hover':
      sendResponse(message.id, hoverForPosition(params.textDocument && params.textDocument.uri, params.position || { line: 0, character: 0 }));
      return;
    case 'textDocument/definition':
      sendResponse(message.id, definitionsForPosition(params.textDocument && params.textDocument.uri, params.position || { line: 0, character: 0 }));
      return;
    case 'textDocument/references':
      sendResponse(message.id, referencesForPosition(
        params.textDocument && params.textDocument.uri,
        params.position || { line: 0, character: 0 },
        !!(params.context && params.context.includeDeclaration)
      ));
      return;
    case 'textDocument/documentSymbol':
      sendResponse(message.id, documentSymbols(params.textDocument && params.textDocument.uri));
      return;
    default:
      sendErrorResponse(message.id, -32601, `Method not found: ${method}`);
  }
}

function handleNotification(message) {
  const method = message.method;
  const params = message.params || {};
  switch (method) {
    case 'initialized':
      return;
    case 'exit':
      process.exit(shutdownRequested ? 0 : 1);
      return;
    case 'textDocument/didOpen': {
      const doc = params.textDocument;
      if (!doc || !doc.uri) return;
      documents.set(doc.uri, { text: doc.text || '', version: doc.version || 0, languageId: doc.languageId || 'poron' });
      scheduleValidation(doc.uri);
      return;
    }
    case 'textDocument/didChange': {
      const doc = params.textDocument;
      if (!doc || !doc.uri) return;
      const changes = params.contentChanges || [];
      const last = changes[changes.length - 1];
      const existing = documents.get(doc.uri) || { text: '', version: 0 };
      documents.set(doc.uri, {
        text: last && typeof last.text === 'string' ? last.text : existing.text,
        version: doc.version === undefined ? existing.version + 1 : doc.version,
        languageId: existing.languageId || 'poron'
      });
      scheduleValidation(doc.uri);
      return;
    }
    case 'textDocument/didSave': {
      const doc = params.textDocument;
      if (!doc || !doc.uri) return;
      if (typeof params.text === 'string' && documents.has(doc.uri)) {
        const existing = documents.get(doc.uri);
        documents.set(doc.uri, { text: params.text, version: existing.version + 1, languageId: existing.languageId });
      }
      scheduleValidation(doc.uri);
      return;
    }
    case 'textDocument/didClose': {
      const doc = params.textDocument;
      if (!doc || !doc.uri) return;
      documents.delete(doc.uri);
      analysisCache.delete(doc.uri);
      if (validateTimers.has(doc.uri)) clearTimeout(validateTimers.get(doc.uri));
      validateTimers.delete(doc.uri);
      const run = checkRuns.get(doc.uri);
      if (run && run.child) run.child.kill();
      checkRuns.delete(doc.uri);
      publishCheckDiagnostics(doc.uri, new Map());
      checkPublishedUris.delete(doc.uri);
      return;
    }
    case 'workspace/didChangeConfiguration': {
      const settings = params.settings && params.settings.poron;
      if (settings) {
        if (typeof settings.maxNumberOfProblems === 'number') maxNumberOfProblems = settings.maxNumberOfProblems;
        if (typeof settings.trace === 'string') traceLevel = settings.trace.server || settings.trace;
        if (settings.executable && typeof settings.executable.path === 'string') {
          executablePath = settings.executable.path;
        } else if (typeof settings['executable.path'] === 'string') {
          executablePath = settings['executable.path'];
        } else if (typeof settings.executablePath === 'string') {
          executablePath = settings.executablePath;
        }
      }
      for (const uri of documents.keys()) scheduleValidation(uri);
      return;
    }
    case '$/cancelRequest':
      return;
    default:
      trace(`ignored notification ${method}`, true);
  }
}

function handleMessage(message) {
  try {
    if (Object.prototype.hasOwnProperty.call(message, 'id')) {
      handleRequest(message);
    } else {
      handleNotification(message);
    }
  } catch (error) {
    if (Object.prototype.hasOwnProperty.call(message, 'id')) {
      sendErrorResponse(message.id, -32603, error && error.message ? error.message : String(error));
    } else {
      process.stderr.write(`[poron-lsp] ${error && error.stack ? error.stack : error}\n`);
    }
  }
}

function processInputBuffer() {
  while (true) {
    const headerEnd = inputBuffer.indexOf('\r\n\r\n');
    if (headerEnd < 0) return;
    const header = inputBuffer.slice(0, headerEnd).toString('ascii');
    const match = /content-length:\s*(\d+)/i.exec(header);
    if (!match) {
      inputBuffer = inputBuffer.slice(headerEnd + 4);
      continue;
    }
    const length = parseInt(match[1], 10);
    const start = headerEnd + 4;
    if (inputBuffer.length < start + length) return;
    const body = inputBuffer.slice(start, start + length).toString('utf8');
    inputBuffer = inputBuffer.slice(start + length);
    try {
      handleMessage(JSON.parse(body));
    } catch (error) {
      process.stderr.write(`[poron-lsp] invalid message: ${error && error.message ? error.message : error}\n`);
    }
  }
}

if (require.main === module) {
  process.stdin.on('data', chunk => {
    inputBuffer = Buffer.concat([inputBuffer, chunk]);
    processInputBuffer();
  });

  process.stdin.on('end', () => {
    process.exit(shutdownRequested ? 0 : 1);
  });
}

module.exports = {
  tokenize,
  analyzeText,
  positionToOffset,
  buildGlobalCompletionItems,
  buildMemberCompletionItems,
  extractIncludes,
  resolveIncludePath,
  parseCheckDiagnostics,
  uriToPath,
  pathToUri
};
