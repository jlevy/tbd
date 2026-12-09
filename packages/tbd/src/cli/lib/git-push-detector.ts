/**
 * Shell-aware `git push` detection for the generated closing hook.
 *
 * The closing hook runs after every Bash tool call and must decide, from the hook's
 * JSON input, whether the command ran `git push`. A substring or glob test misses
 * common forms (`git -C dir push`, `env VAR=1 git push`, a push on the second line)
 * and fires on others that never push (`echo git push`). This program tokenizes the
 * command the way a shell separates commands and words, and reports a push only when
 * `git push` is the command itself, after any assignments, decorators such as `env` or
 * `command`, and git's global options.
 *
 * A literal script passed to `eval` or to `sh`, `bash`, `dash`, `ksh`, or `zsh` with
 * `-c` runs as a command, so the detector parses it the same way, without executing
 * anything, to a fixed nesting depth. A script that is only known at run time, such as
 * `eval "$cmd"`, cannot be classified. The tokenizer follows quotes but not heredocs,
 * `$(...)`, `$'...'`, or comments; when a quote character in one of them leaves it
 * inside a quote at the end of the command, it has misread the rest, so the detector
 * then also reports a push when the text has `git push` at the start of a command. It
 * errs toward a spurious reminder rather than a missed one.
 *
 * The source is embedded in the generated hook and run with `node -e`, so the hook
 * needs no jq and no file outside the script. It prints `yes` or `no`, and exits 1
 * with a message on stderr when the input is not valid hook JSON, so a broken hook
 * input fails visibly instead of silently skipping the reminder.
 *
 * Embedding constraints, checked by tests: the source is placed inside single quotes
 * in Bash, so it never contains a single quote (it builds one with
 * `String.fromCharCode(39)`), and it is a raw template, so it contains no backtick
 * and no `${`.
 */
export const GIT_PUSH_DETECTOR_JS = String.raw`const fs = require("node:fs");
const SINGLE_QUOTE = String.fromCharCode(39);
const SEPARATORS = new Set(["\n", ";", "&", "(", ")", "{", "|", "}"]);
const DECORATORS = new Set(["command", "env", "exec", "nohup", "sudo", "time", "timeout", "nice", "xargs"]);
const SHELLS = new Set(["bash", "dash", "ksh", "sh", "zsh"]);
const KEYWORDS = new Set(["!", "coproc", "do", "elif", "else", "if", "then", "until", "while"]);
const DECORATOR_VALUE_OPTIONS = {
  nice: new Set(["-n", "--adjustment"]),
  xargs: new Set(["-a", "-d", "-E", "-e", "-I", "-i", "-L", "-l", "-n", "-P", "-s", "--arg-file", "--delimiter", "--eof", "--replace", "--max-lines", "--max-args", "--max-procs", "--max-chars"]),
  env: new Set(["-C", "-S", "-u", "--chdir", "--split-string", "--unset"]),
  exec: new Set(["-a", "--argv0"]),
  sudo: new Set(["-C", "-D", "-R", "-T", "-g", "-h", "-p", "-u", "--chdir",
    "--chroot", "--command-timeout", "--group", "--host", "--prompt", "--user"]),
  time: new Set(["-f", "-o", "--format", "--output"]),
  timeout: new Set(["-k", "-s", "--kill-after", "--signal"]),
};
const GIT_VALUE_OPTIONS = new Set([
  "-C", "-c", "--config-env", "--exec-path", "--git-dir", "--namespace",
  "--super-prefix", "--work-tree",
]);
const GIT_TERMINAL_OPTIONS = new Set(["-h", "-v", "--help", "--list-cmds", "--version"]);
const SHELL_VALUE_OPTIONS = new Set(["+O", "+o", "-O", "-o", "--init-file", "--rcfile"]);
const MAX_NESTING = 4;
const TEXT_PUSH = /(?:^|[\r\n;&|(){}])[ \t]*git[ \t]+push(?:\s|$)/u;

function tokenize(command) {
  const tokens = [];
  let word = "";
  let quote = "";
  let escaped = false;
  const flush = () => {
    if (word !== "") tokens.push(word);
    word = "";
  };
  for (const char of command) {
    if (escaped) {
      if (char !== "\n") word += char;
      escaped = false;
    } else if (quote !== "") {
      if (char === quote) quote = "";
      else if (quote === "\"" && char === "\\") escaped = true;
      else word += char;
    } else if (char === "\\") {
      escaped = true;
    } else if (char === "\"" || char === SINGLE_QUOTE) {
      quote = char;
    } else if (SEPARATORS.has(char)) {
      flush();
      tokens.push(null);
    } else if (/\s/u.test(char)) {
      flush();
    } else {
      word += char;
    }
  }
  if (escaped) word += "\\";
  flush();
  return { tokens, unterminated: quote !== "" };
}

function isTerminalGitOption(token) {
  return GIT_TERMINAL_OPTIONS.has(token) || /^--(help|list-cmds|version)=/u.test(token);
}

function evalScript(words) {
  return (words[0] === "--" ? words.slice(1) : words).join(" ");
}

function shellScript(words) {
  let sawC = false;
  for (let i = 0; i < words.length; i++) {
    const word = words[i];
    if (word === "--") return sawC && i + 1 < words.length ? words[i + 1] : "";
    if (SHELL_VALUE_OPTIONS.has(word)) i++;
    else if (/^-[A-Za-z]+$/u.test(word) && word.includes("c")) sawC = true;
    else if (!/^[-+]/u.test(word)) return sawC ? word : "";
  }
  return "";
}

function containsGitPush(command, depth) {
  const { tokens, unterminated } = tokenize(command);
  if (unterminated && TEXT_PUSH.test(command)) return true;
  const nestedPush = (script) =>
    depth < MAX_NESTING ? containsGitPush(script, depth + 1) : TEXT_PUSH.test(script);
  let atCommandStart = true;
  let scanningGit = false;
  let decorator = "";
  let timeoutDuration = false;
  let skipDecoratorValue = false;
  let skipGitValue = false;
  let script = null;
  for (const token of [...tokens, null]) {
    if (token === null) {
      if (script !== null && nestedPush(script.of(script.words))) return true;
      atCommandStart = true;
      scanningGit = false;
      decorator = "";
      timeoutDuration = false;
      skipDecoratorValue = false;
      skipGitValue = false;
      script = null;
    } else if (script !== null) {
      script.words.push(token);
    } else if (scanningGit) {
      if (skipGitValue) skipGitValue = false;
      else if (token === "push") return true;
      else if (isTerminalGitOption(token)) scanningGit = false;
      else if (GIT_VALUE_OPTIONS.has(token)) skipGitValue = true;
      else if (!token.startsWith("-")) scanningGit = false;
    } else if (atCommandStart) {
      if (skipDecoratorValue) skipDecoratorValue = false;
      else if (/^[A-Za-z_][A-Za-z0-9_]*=/u.test(token) || KEYWORDS.has(token)) continue;
      else if (token === "eval") script = { of: evalScript, words: [] };
      else if (DECORATORS.has(token)) {
        decorator = token;
        timeoutDuration = token === "timeout";
      } else if (DECORATOR_VALUE_OPTIONS[decorator]?.has(token)) skipDecoratorValue = true;
      else if (decorator !== "" && token.startsWith("-")) continue;
      else if (timeoutDuration) timeoutDuration = false;
      else if (token === "git" || token.endsWith("/git")) {
        scanningGit = true;
        atCommandStart = false;
      } else if (SHELLS.has(token.slice(token.lastIndexOf("/") + 1))) {
        script = { of: shellScript, words: [] };
      } else atCommandStart = false;
    }
  }
  return false;
}

let input;
try {
  input = JSON.parse(fs.readFileSync(0, "utf8"));
} catch {
  console.error("[tbd] The closing hook received invalid hook JSON on stdin.");
  process.exit(1);
}
const command = input?.tool_input?.command;
process.stdout.write(typeof command === "string" && containsGitPush(command, 0) ? "yes" : "no");
`;

// =============================================================================
// TypeScript shell-aware command classifiers (used by `tbd hook` adapters)
// =============================================================================

const TS_SEPARATORS = new Set(['\n', ';', '&', '(', ')', '{', '|', '}']);
const TS_DECORATORS = new Set([
  'command',
  'env',
  'exec',
  'nohup',
  'sudo',
  'time',
  'timeout',
  'nice',
  'xargs',
]);
const TS_SHELLS = new Set(['bash', 'dash', 'ksh', 'sh', 'zsh']);
const TS_KEYWORDS = new Set(['!', 'coproc', 'do', 'elif', 'else', 'if', 'then', 'until', 'while']);
const TS_DECORATOR_VALUE_OPTIONS: Record<string, Set<string>> = {
  nice: new Set(['-n', '--adjustment']),
  xargs: new Set([
    '-a',
    '-d',
    '-E',
    '-e',
    '-I',
    '-i',
    '-L',
    '-l',
    '-n',
    '-P',
    '-s',
    '--arg-file',
    '--delimiter',
    '--eof',
    '--replace',
    '--max-lines',
    '--max-args',
    '--max-procs',
    '--max-chars',
  ]),
  env: new Set(['-C', '-S', '-u', '--chdir', '--split-string', '--unset']),
  exec: new Set(['-a', '--argv0']),
  sudo: new Set([
    '-C',
    '-D',
    '-R',
    '-T',
    '-g',
    '-h',
    '-p',
    '-u',
    '--chdir',
    '--chroot',
    '--command-timeout',
    '--group',
    '--host',
    '--prompt',
    '--user',
  ]),
  time: new Set(['-f', '-o', '--format', '--output']),
  timeout: new Set(['-k', '-s', '--kill-after', '--signal']),
};
const TS_GIT_VALUE_OPTIONS = new Set([
  '-C',
  '-c',
  '--config-env',
  '--exec-path',
  '--git-dir',
  '--namespace',
  '--super-prefix',
  '--work-tree',
]);
const TS_GIT_TERMINAL_OPTIONS = new Set(['-h', '-v', '--help', '--list-cmds', '--version']);
const TS_SHELL_VALUE_OPTIONS = new Set(['+O', '+o', '-O', '-o', '--init-file', '--rcfile']);
const TS_TBD_GLOBAL_VALUE_OPTIONS = new Set(['--color']);
const TS_TBD_GLOBAL_FLAG_OPTIONS = new Set(['--verbose', '--quiet', '--json', '--debug']);
const TS_MAX_NESTING = 4;
const TS_TEXT_PUSH = /(?:^|[\r\n;&|(){}])[ \t]*git[ \t]+push(?:\s|$)/u;

function tsTokenize(command: string): {
  tokens: (string | null)[];
  unterminated: boolean;
  hasShellControl: boolean;
  successProvesAllCommands: boolean;
} {
  const tokens: (string | null)[] = [];
  let hasShellControl = false;
  let successProvesAllCommands = true;
  let word = '';
  let quote = '';
  let escaped = false;
  const flush = () => {
    if (word !== '') {
      tokens.push(word);
    }
    word = '';
  };
  const trimmed = command.trim();
  for (let i = 0; i < trimmed.length; i++) {
    const char = trimmed[i]!;
    if (escaped) {
      if (char !== '\n') {
        word += char;
      }
      escaped = false;
    } else if (quote !== '') {
      if (char === quote) {
        quote = '';
      } else if (quote === '"' && char === '\\') {
        escaped = true;
      } else {
        word += char;
      }
    } else if (char === '\\') {
      escaped = true;
    } else if (char === '"' || char === "'") {
      quote = char;
    } else if (char === '#' && word === '') {
      // POSIX shell comment: skip to the newline so commented-out commands never execute
      // or clear a pending push reminder.
      while (i + 1 < trimmed.length && trimmed[i + 1] !== '\n') {
        i++;
      }
    } else if (char === '`') {
      // Backtick command substitution is not parsed; never allow aggregate exit 0 to prove sync ran.
      successProvesAllCommands = false;
      word += char;
    } else if (char === '$' && trimmed[i + 1] === "'") {
      // ANSI-C $'...' quoting escapes \' inside single quotes; do not let it prove sync ran.
      successProvesAllCommands = false;
      word += char;
    } else if ((char === '>' || char === '<') && trimmed[i + 1] === '&') {
      // FD redirections like 2>&1, >&2, 0<&3 are not backgrounding `&` separators.
      if (word !== '' && !/^\d+$/u.test(word)) {
        flush();
      }
      word += `${char}&`;
      i++;
    } else if (char === '&' && trimmed[i + 1] === '>') {
      // Combined stdout+stderr redirections like &>/dev/null or &>>/tmp/log are not `&` separators.
      if (word !== '') {
        flush();
      }
      word += '&>';
      i++;
    } else if (TS_SEPARATORS.has(char)) {
      flush();
      tokens.push(null);
      hasShellControl = true;
      // Only an && chain makes a successful aggregate exit prove every command succeeded.
      if (char === '&' && trimmed[i + 1] === '&') {
        i++;
      } else {
        successProvesAllCommands = false;
      }
    } else if (/\s/u.test(char)) {
      flush();
    } else {
      word += char;
    }
  }
  if (escaped) {
    word += '\\';
  }
  flush();
  return { tokens, unterminated: quote !== '', hasShellControl, successProvesAllCommands };
}

function tsEvalScript(words: string[]): string {
  return (words[0] === '--' ? words.slice(1) : words).join(' ');
}

function tsShellScript(words: string[]): string {
  let sawC = false;
  for (let i = 0; i < words.length; i++) {
    const word = words[i]!;
    if (word === '--') {
      return sawC && i + 1 < words.length ? words[i + 1]! : '';
    }
    if (TS_SHELL_VALUE_OPTIONS.has(word)) {
      i++;
    } else if (/^-[A-Za-z]+$/u.test(word) && word.includes('c')) {
      sawC = true;
    } else if (!/^[-+]/u.test(word)) {
      return sawC ? word : '';
    }
  }
  return '';
}

interface DetectedEvents {
  hasShellControl: boolean;
  successProvesAllCommands: boolean;
  sawGitPush: boolean;
  sawTbdSync: boolean;
  /** True when the last relevant event in command order was `git push` (not followed by `tbd sync`). */
  lastWasGitPush: boolean;
}

function scanCommandEvents(command: string, depth: number, out: DetectedEvents): void {
  const { tokens, unterminated, hasShellControl, successProvesAllCommands } = tsTokenize(command);
  out.hasShellControl ||= hasShellControl;
  out.successProvesAllCommands &&= successProvesAllCommands && !unterminated;

  const scanNested = (script: string) => {
    if (depth < TS_MAX_NESTING) {
      scanCommandEvents(script, depth + 1, out);
    } else {
      out.successProvesAllCommands = false;
      if (TS_TEXT_PUSH.test(script)) {
        out.sawGitPush = true;
        out.lastWasGitPush = true;
      }
    }
  };

  let atCommandStart = true;
  let scanningGit = false;
  let scanningTbd = false;
  let tbdHasSubcommand = false;
  let tbdIsSync = false;
  let tbdSyncIsReadOnly = false;
  let tbdSyncSawDocs = false;
  let tbdSyncSawIntegrations = false;
  let tbdSyncSawIssues = false;
  let decorator = '';
  let timeoutDuration = false;
  let skipDecoratorValue = false;
  let skipGitValue = false;
  let skipTbdValue = false;
  let script: { of: (words: string[]) => string; words: string[] } | null = null;

  const finalizeCommand = () => {
    if (script !== null) {
      scanNested(script.of(script.words));
    }
    const syncsIssues =
      tbdIsSync &&
      !tbdSyncIsReadOnly &&
      (tbdSyncSawIssues || (!tbdSyncSawDocs && !tbdSyncSawIntegrations));
    if (syncsIssues) {
      out.sawTbdSync = true;
      out.lastWasGitPush = false;
    }
    atCommandStart = true;
    scanningGit = false;
    scanningTbd = false;
    tbdHasSubcommand = false;
    tbdIsSync = false;
    tbdSyncIsReadOnly = false;
    tbdSyncSawDocs = false;
    tbdSyncSawIntegrations = false;
    tbdSyncSawIssues = false;
    decorator = '';
    timeoutDuration = false;
    skipDecoratorValue = false;
    skipGitValue = false;
    skipTbdValue = false;
    script = null;
  };

  for (const token of [...tokens, null]) {
    if (token === null) {
      finalizeCommand();
    } else if (script !== null) {
      script.words.push(token);
    } else if (scanningGit) {
      if (skipGitValue) {
        skipGitValue = false;
      } else if (token === 'push') {
        out.sawGitPush = true;
        out.lastWasGitPush = true;
        scanningGit = false;
      } else if (
        TS_GIT_TERMINAL_OPTIONS.has(token) ||
        /^--(help|list-cmds|version)=/u.test(token)
      ) {
        scanningGit = false;
      } else if (TS_GIT_VALUE_OPTIONS.has(token)) {
        skipGitValue = true;
      } else if (!token.startsWith('-')) {
        scanningGit = false;
      }
    } else if (scanningTbd) {
      if (skipTbdValue) {
        skipTbdValue = false;
      } else if (!tbdHasSubcommand) {
        if (token === '--dry-run') {
          tbdSyncIsReadOnly = true;
        } else if (TS_TBD_GLOBAL_VALUE_OPTIONS.has(token)) {
          skipTbdValue = true;
        } else if (TS_TBD_GLOBAL_FLAG_OPTIONS.has(token) || token.startsWith('--color=')) {
          continue;
        } else if (token.startsWith('-')) {
          // Help/version and unknown options do not establish that a sync executed.
          tbdSyncIsReadOnly = true;
        } else {
          tbdHasSubcommand = true;
          tbdIsSync = token === 'sync';
        }
      } else if (tbdIsSync) {
        if (
          token === '--status' ||
          token === '--dry-run' ||
          token === '--pull' ||
          token === '--help' ||
          token === '--version' ||
          token === '-h'
        ) {
          tbdSyncIsReadOnly = true;
        } else if (token === '--docs') {
          tbdSyncSawDocs = true;
        } else if (token === '--integrations') {
          tbdSyncSawIntegrations = true;
        } else if (token === '--issues') {
          tbdSyncSawIssues = true;
        }
      }
    } else if (atCommandStart) {
      if (skipDecoratorValue) {
        skipDecoratorValue = false;
      } else if (TS_KEYWORDS.has(token)) {
        out.successProvesAllCommands = false;
      } else if (/^[A-Za-z_][A-Za-z0-9_]*=/u.test(token)) {
        continue;
      } else if (token === 'eval') {
        out.successProvesAllCommands = false;
        script = { of: tsEvalScript, words: [] };
      } else if (TS_DECORATORS.has(token)) {
        // Wrappers can inspect commands without running them (command -v, env --help,
        // sudo -l). Keep push detection broad, but only direct syncs may clear state.
        out.successProvesAllCommands = false;
        decorator = token;
        timeoutDuration = token === 'timeout';
      } else if (TS_DECORATOR_VALUE_OPTIONS[decorator]?.has(token)) {
        skipDecoratorValue = true;
      } else if (decorator !== '' && token.startsWith('-')) {
        continue;
      } else if (timeoutDuration) {
        timeoutDuration = false;
      } else if (token === 'git' || token.endsWith('/git')) {
        scanningGit = true;
        atCommandStart = false;
      } else if (token === 'tbd' || token.endsWith('/tbd')) {
        scanningTbd = true;
        atCommandStart = false;
      } else if (TS_SHELLS.has(token.slice(token.lastIndexOf('/') + 1))) {
        out.successProvesAllCommands = false;
        script = { of: tsShellScript, words: [] };
      } else {
        atCommandStart = false;
      }
    }
  }

  if (unterminated && TS_TEXT_PUSH.test(command)) {
    // Match GIT_PUSH_DETECTOR_JS: record an additive git-push hit after scanning complete
    // tokens so an earlier `tbd sync` cannot clear a `git push` hidden after an unterminated quote.
    out.sawGitPush = true;
    out.lastWasGitPush = true;
  }
}

/**
 * Shell-aware detection of whether a shell command invokes `git push`.
 */
export function containsGitPush(command: string): boolean {
  const events: DetectedEvents = {
    hasShellControl: false,
    successProvesAllCommands: true,
    sawGitPush: false,
    sawTbdSync: false,
    lastWasGitPush: false,
  };
  scanCommandEvents(command, 0, events);
  return events.sawGitPush;
}

/**
 * Classify a completed shell command for closing reminders. A compound command may
 * push before failing, and a masked sync failure must not clear an earlier push.
 * Only direct invocations in a successful command or && chain prove sync succeeded.
 */
export function classifyHookShellCommand(
  command: string,
  succeeded = true,
): 'push' | 'sync' | 'none' {
  const events: DetectedEvents = {
    hasShellControl: false,
    successProvesAllCommands: true,
    sawGitPush: false,
    sawTbdSync: false,
    lastWasGitPush: false,
  };
  scanCommandEvents(command, 0, events);
  const syncSucceeded = succeeded && events.successProvesAllCommands && events.sawTbdSync;
  if (events.sawGitPush && (events.lastWasGitPush || !syncSucceeded)) {
    return succeeded || events.hasShellControl || !events.successProvesAllCommands
      ? 'push'
      : 'none';
  }
  return syncSucceeded ? 'sync' : 'none';
}
