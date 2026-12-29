#!/usr/bin/env python3
"""analyze_logs.py - turn Claude Code session logs (.jsonl) into a neutral record.

Usage
    python analyze_logs.py <logs> [<logs> ...] --out <folder> [options]

    <logs>  a folder (every *.jsonl file directly inside it is read; add
            --recursive to include sub-folders such as subagent logs) or one
            or more individual .jsonl files.

Output (in <folder>/agent_report_<name>_<run start UTC>_<session>/, or straight in
<folder> with --no-subfolder)
    <folder>/AGENT_LOG.md   the report
    <folder>/turns.csv      one row per turn
    <folder>/issues.csv     one row per issue
    <folder>/skills.csv     one row per skill-related event (section 3 of the report)
    <folder>/AGENT_LOG_DETAIL.md  full tool inputs and outputs (only with --detail)

Guarantees
    * Python standard library only; no network, no AI, fixed rules only.
    * Log files are opened read-only ("rb") and never written.
    * Identical input gives byte-identical output (no clock, no randomness,
      every collection is sorted or kept in file order).
    * Broken or unknown lines are reported under "Data quality notes";
      they never stop the run.
"""

import argparse
import csv
import json
import os
import posixpath
import re
import sys
from bisect import bisect_right
from collections import Counter, OrderedDict, defaultdict
from datetime import datetime, timedelta, timezone

GENERATOR = "analyze_logs.py 3.0"

# --------------------------------------------------------------------------
# Fixed rules
# --------------------------------------------------------------------------

ANALYZED_TYPES = {"user", "assistant", "system", "summary", "cost-state"}
COUNTED_TYPES = {"file-history-snapshot", "file-history-delta", "queue-operation",
                 "attachment", "progress", "ai-title", "api-request", "api-request-blob",
                 "api-request-route", "api-request-shape", "atis-latch", "call-started",
                 "data-flow-records", "derived-from", "last-prompt", "mode",
                 "permission-mode", "session-owner", "tools-used"}
KNOWN_TYPES = ANALYZED_TYPES | COUNTED_TYPES

SETUP_FIELDS = ["version", "cwd", "gitBranch", "permissionMode",
                "entrypoint", "userType"]

SETUP_SLASH_COMMANDS = {
    "/model", "/permissions", "/allowed-tools", "/config", "/mcp", "/add-dir",
    "/init", "/memory", "/hooks", "/agents", "/output-style", "/plugin",
    "/login", "/logout", "/clear", "/compact", "/resume", "/ide", "/status",
    "/privacy-settings", "/install-github-app", "/terminal-setup", "/vim",
}

SETUP_FILE_RE = re.compile(
    r"(?:^|[/\\\s'\"=])(?:CLAUDE\.md|CLAUDE\.local\.md|AGENTS\.md|\.mcp\.json|"
    r"settings(?:\.local)?\.json|\.claude[/\\])")

SUBAGENT_TOOLS = {"Task", "Agent"}
SKILL_TOOLS = {"Skill"}

# Tools whose output is file or web content; failure-signal search skips them
# because source code and documentation routinely contain words like "Error:".
CONTENT_TOOLS = {"Read", "Grep", "Glob", "LS", "NotebookRead", "WebFetch",
                 "WebSearch", "TodoWrite", "Write", "Edit", "MultiEdit",
                 "NotebookEdit"}

TOOL_FIELD_ORDER = {
    "Bash": ["description", "command", "timeout", "run_in_background"],
    "Read": ["file_path", "offset", "limit"],
    "Write": ["file_path", "content"],
    "Edit": ["file_path", "old_string", "new_string", "replace_all"],
    "MultiEdit": ["file_path", "edits"],
    "Grep": ["pattern", "path", "glob", "type", "output_mode"],
    "Glob": ["pattern", "path"],
    "Task": ["subagent_type", "description", "prompt"],
    "Agent": ["subagent_type", "description", "prompt"],
    "Skill": ["skill", "command", "args"],
    "WebFetch": ["url", "prompt"],
    "WebSearch": ["query"],
    "TodoWrite": ["todos"],
}

FAILURE_SIGNALS = [
    ("npm error", re.compile(r"\bnpm (?:ERR!|error)\b")),
    ("TypeScript error", re.compile(r"\berror TS\d+\b")),
    ("N failed", re.compile(r"(?<![\w.])[1-9]\d*\s+(?:failed|failing)\b")),
    ("N errors", re.compile(r"(?<![\w.])[1-9]\d*\s+errors?\b")),
    ("Markdown Error heading", re.compile(r"^\s*#{1,6}\s*Error\b")),
    ("Python traceback", re.compile(r"^\s*Traceback \(most recent call last\)")),
    ("FAIL/FAILED line", re.compile(r"^\s*(?:FAIL|FAILED)\b")),
    ("line starts with Error:", re.compile(r"^\s*(?:[A-Z][A-Za-z]*)?Error:\s")),
    ("line starts with error", re.compile(r"^error\b")),
    ("non-zero exit code", re.compile(
        r"(?i)\bexit(?:ed)?(?: with)? (?:code|status)\s*[1-9]\d*\b")),
    ("command not found", re.compile(r"\bcommand not found\b")),
    ("fatal:", re.compile(r"^\s*fatal:\s")),
    ("ELIFECYCLE", re.compile(r"\bELIFECYCLE\b")),
    ("build failed", re.compile(
        r"\b(?:BUILD FAILED|[Bb]uild failed|[Cc]ompilation failed)\b")),
    ("panic:", re.compile(r"^panic:\s")),
]

# Lines matching any of these are never failure signals.
FAILURE_EXCLUSIONS = [
    re.compile(r"(?i)not found\.\s*Continuing without it"),
    re.compile(r"(?i)\b(?:no|0) (?:errors?|failures?) (?:found|detected|reported)\b"),
]

INTERRUPT_RE = re.compile(r"\[Request interrupted by user")
SYSREM_RE = re.compile(r"<system-reminder>.*?</system-reminder>", re.S)
CMD_NAME_RE = re.compile(r"<command-name>(.*?)</command-name>", re.S)
CMD_ARGS_RE = re.compile(r"<command-args>(.*?)</command-args>", re.S)
CMD_STDOUT_RE = re.compile(r"<local-command-stdout>(.*?)</local-command-stdout>", re.S)
SYSTEM_PROMPT_KEYS = {"systemprompt", "system_prompt", "appendsystemprompt",
                      "customsystemprompt"}

# --------------------------------------------------------------------------
# Redaction
# --------------------------------------------------------------------------

REDACTIONS = Counter()

_SIMPLE_REDACT = [
    ("private key", re.compile(
        r"-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----.*?-----END [A-Z0-9 ]*PRIVATE KEY-----",
        re.S)),
    ("api key", re.compile(r"\bsk-ant-[A-Za-z0-9_\-]{8,}")),
    ("api key", re.compile(r"\bsk-(?:proj-)?[A-Za-z0-9_\-]{20,}")),
    ("api key", re.compile(r"\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{20,}")),
    ("api key", re.compile(r"\bgithub_pat_[A-Za-z0-9_]{20,}")),
    ("api key", re.compile(r"\bglpat-[A-Za-z0-9_\-]{20,}")),
    ("api key", re.compile(r"\bxox[abposr]-[A-Za-z0-9\-]{10,}")),
    ("api key", re.compile(r"\b(?:AKIA|ASIA)[0-9A-Z]{16}\b")),
    ("api key", re.compile(r"\bAIza[0-9A-Za-z_\-]{35}")),
    ("api key", re.compile(r"\b(?:sk|pk|rk)_(?:live|test)_[A-Za-z0-9]{10,}")),
    ("api key", re.compile(r"\bnpm_[A-Za-z0-9]{30,}")),
    ("token", re.compile(
        r"\beyJ[A-Za-z0-9_\-]{5,}\.[A-Za-z0-9_\-]{5,}\.[A-Za-z0-9_\-]{5,}")),
    ("account id", re.compile(r"\b(?:acct|cus)_[A-Za-z0-9]{8,}")),
    ("email address", re.compile(
        r"[A-Za-z0-9._%+\-]+@[A-Za-z0-9\-]+(?:\.[A-Za-z0-9\-]+)*\.[A-Za-z]{2,}")),
]
_BEARER_RE = re.compile(r"(?i)\b(bearer|basic|token)(\s+)([A-Za-z0-9._~+/\-]{16,}=*)")
_URLCRED_RE = re.compile(r"(\b[a-zA-Z][a-zA-Z0-9+.\-]*://[^/\s:@]+):([^@\s/]+)@")
_ARN_RE = re.compile(r"(arn:aws[a-z\-]*:[a-z0-9\-]*:[a-z0-9\-]*:)(\d{12})")
_AWS_ACCT_RE = re.compile(r"(?i)(\baws[_\- ]?account(?:[_\- ]?id)?\b\W{0,3})(\d{12})\b")
_VALUE = r"(\[REDACTED[^\]]*\]|\"[^\"\n]*\"|'[^'\n]*'|[^\s\"',;)}\]]+)"
_SECRET_KV_RE = re.compile(
    r"(?i)([\"']?\b[A-Za-z0-9_.\-]*(?:password|passwd|pwd|passphrase|secret|"
    r"token|api[_\-]?key|apikey|access[_\-]?key|private[_\-]?key|auth[_\-]?key|"
    r"credentials?)[A-Za-z0-9_.\-]*[\"']?\s*[:=]\s*)" + _VALUE)
_ACCOUNT_KV_RE = re.compile(
    r"(?i)([\"']?\b[A-Za-z0-9_.\-]*(?:account|org|organization|tenant|"
    r"customer|subscription|user)[_\-]?(?:id|uuid)s?[\"']?\s*[:=]\s*)" + _VALUE)
_NOT_SECRET_VALUE = re.compile(
    r"(?i)^[\"']?(?:\d{1,9}|true|false|null|none|undefined|\*+|\[REDACTED[^\]]*\]|"
    r"\$\{?[A-Za-z_][A-Za-z0-9_]*\}?|process\.env\.[A-Za-z0-9_.]+|"
    r"os\.environ.*|<[^>]*>)?[\"']?$")
_COUNTLIKE_KEY = re.compile(r"(?i)tokens?[_\-]?(?:count|usage|limit|s)\b|max[_\-]?tokens|_tokens\b|Tokens\b")


def _kv_sub(kind, regex, text):
    def repl(m):
        key, val = m.group(1), m.group(2)
        if _NOT_SECRET_VALUE.match(val):
            return m.group(0)
        if kind == "secret" and _COUNTLIKE_KEY.search(key):
            return m.group(0)
        REDACTIONS[kind if kind != "secret" else "password/secret/key value"] += 1
        q = val[0] if val[:1] in ("'", '"') else ""
        return key + q + "[REDACTED]" + q
    return regex.sub(repl, text)


def redact(text):
    """Apply every redaction rule to an output string."""
    if not text:
        return text if text is not None else ""
    for kind, rx in _SIMPLE_REDACT:
        def repl(m, kind=kind):
            REDACTIONS[kind] += 1
            return "[REDACTED %s]" % kind
        text = rx.sub(repl, text)

    def bearer(m):
        REDACTIONS["token"] += 1
        return m.group(1) + m.group(2) + "[REDACTED token]"
    text = _BEARER_RE.sub(bearer, text)

    def urlcred(m):
        REDACTIONS["password in URL"] += 1
        return m.group(1) + ":[REDACTED]@"
    text = _URLCRED_RE.sub(urlcred, text)

    def acct(m):
        REDACTIONS["account id"] += 1
        return m.group(1) + "[REDACTED account id]"
    text = _ARN_RE.sub(acct, text)
    text = _AWS_ACCT_RE.sub(acct, text)
    text = _kv_sub("secret", _SECRET_KV_RE, text)
    text = _kv_sub("account id", _ACCOUNT_KV_RE, text)
    return text


SYSREM_COUNT = [0]


def strip_system(text):
    """Remove injected <system-reminder> blocks (system-prompt material)."""
    if not text or "<system-reminder>" not in text:
        return text

    def repl(_m):
        SYSREM_COUNT[0] += 1
        return "[system-reminder omitted]"
    return SYSREM_RE.sub(repl, text)


def clean(text):
    return redact(strip_system(text if isinstance(text, str) else to_text(text)))


# --------------------------------------------------------------------------
# Small helpers
# --------------------------------------------------------------------------

def g(d, *keys):
    for k in keys:
        if not isinstance(d, dict):
            return None
        d = d.get(k)
    return d


def to_text(v):
    if v is None:
        return ""
    if isinstance(v, str):
        return v
    try:
        return json.dumps(v, sort_keys=True, ensure_ascii=False)
    except (TypeError, ValueError):
        return repr(v)


TRUNCATIONS = [0]


def trunc(text, n):
    if n and n > 0 and len(text) > n:
        TRUNCATIONS[0] += 1
        return text[:n] + "\n[... truncated: %d more characters]" % (len(text) - n)
    return text


def one_line(text, n=200):
    t = re.sub(r"\s+", " ", text or "").strip()
    if len(t) > n:
        t = t[:n] + " [...]"
    return t


def cell(text, n=200):
    return one_line(text, n).replace("|", "\\|") or " "


def icode(text):
    text = text.replace("\n", " ")
    runs = re.findall(r"`+", text)
    f = "`" * (max([len(r) for r in runs] + [0]) + 1)
    pad = " " if text.startswith("`") or text.endswith("`") else ""
    return f + pad + text + pad + f


def fence(text, lang="text"):
    runs = re.findall(r"`{3,}", text)
    f = "`" * max(3, max([len(r) for r in runs] + [0]) + 1)
    return "%s%s\n%s\n%s" % (f, lang, text.rstrip("\n"), f)


def quote_block(text):
    return "\n".join("> " + ln if ln else ">" for ln in text.rstrip("\n").split("\n"))


TS_RE = re.compile(r"^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2}):(\d{2})"
                   r"(?:\.(\d+))?(Z|[+-]\d{2}:?\d{2})?$")


def parse_ts(s):
    if not isinstance(s, str):
        return None
    m = TS_RE.match(s.strip())
    if not m:
        return None
    try:
        y, mo, d, h, mi, se = (int(x) for x in m.groups()[:6])
        frac = m.group(7) or "0"
        us = int((frac + "000000")[:6])
        tz = m.group(8)
        off = timedelta(0)
        if tz and tz != "Z":
            sign = 1 if tz[0] == "+" else -1
            hh, mm = int(tz[1:3]), int(tz[-2:])
            off = sign * timedelta(hours=hh, minutes=mm)
        return datetime(y, mo, d, h, mi, se, us, tzinfo=timezone.utc) - off
    except ValueError:
        return None


def fmt_ms(ms):
    if ms is None:
        return "not recorded"
    if isinstance(ms, bool) or not isinstance(ms, (int, float)):
        return "unclassified (non-numeric value %s)" % icode(to_text(ms))
    s_total = ms / 1000.0
    h = int(s_total // 3600)
    m = int((s_total - h * 3600) // 60)
    s = s_total - h * 3600 - m * 60
    if h:
        txt = "%dh %02dm %04.1fs" % (h, m, s)
    elif m:
        txt = "%dm %04.1fs" % (m, s)
    else:
        txt = "%.1fs" % s
    return "%s (%s ms)" % (txt, format(int(round(ms)), ","))


def num(v):
    if isinstance(v, bool) or v is None:
        return "not found"
    if isinstance(v, int):
        return format(v, ",")
    if isinstance(v, float):
        return format(v, ",.4f") if v != int(v) else format(int(v), ",")
    return "unclassified (%s)" % icode(to_text(v))


def intval(v):
    if isinstance(v, bool):
        return 0
    if isinstance(v, int):
        return v
    if isinstance(v, float):
        return int(v)
    return 0


def dt_diff_ms(a, b):
    if a is None or b is None:
        return None
    return int(round((b - a).total_seconds() * 1000))


# --------------------------------------------------------------------------
# Data structures
# --------------------------------------------------------------------------

class Rec(object):
    __slots__ = ("fidx", "fname", "stem", "line", "obj", "type", "sid", "ts",
                 "dt", "side", "cite", "group")

    def __init__(self, fidx, fname, line, obj):
        self.fidx, self.fname, self.line, self.obj = fidx, fname, line, obj
        self.stem = os.path.splitext(fname)[0]
        t = obj.get("type")
        self.type = t if isinstance(t, str) else None
        s = obj.get("sessionId")
        self.sid = s if isinstance(s, str) and s else None
        ts = obj.get("timestamp")
        self.ts = ts if isinstance(ts, str) else None
        self.dt = parse_ts(self.ts)
        self.side = obj.get("isSidechain") is True
        self.cite = None
        self.group = None


class Notes(object):
    """Data quality notes: category -> list of (citation, detail)."""

    def __init__(self):
        self.items = OrderedDict()

    def add(self, cat, where, detail=""):
        self.items.setdefault(cat, []).append((where, detail))


TOKEN_KEYS = [("input", "input_tokens"), ("output", "output_tokens"),
              ("cache_write", "cache_creation_input_tokens"),
              ("cache_read", "cache_read_input_tokens")]


def zero_tokens():
    return OrderedDict((k, 0) for k, _ in TOKEN_KEYS)


def add_usage(acc, usage):
    for k, src in TOKEN_KEYS:
        acc[k] += intval(usage.get(src)) if isinstance(usage, dict) else 0


# --------------------------------------------------------------------------
# Reading
# --------------------------------------------------------------------------

def collect_files(paths, recursive, notes):
    files, skipped_dirs = [], []
    for p in paths:
        if os.path.isdir(p):
            if recursive:
                for root, dirs, names in os.walk(p):
                    dirs.sort()
                    for n in sorted(names):
                        if n.endswith(".jsonl"):
                            files.append(os.path.join(root, n))
            else:
                for n in sorted(os.listdir(p)):
                    fp = os.path.join(p, n)
                    if n.endswith(".jsonl") and os.path.isfile(fp):
                        files.append(fp)
                    elif os.path.isdir(fp):
                        for root, dirs, names in os.walk(fp):
                            if any(x.endswith(".jsonl") for x in names):
                                skipped_dirs.append(root)
                                break
        elif os.path.isfile(p):
            files.append(p)
        else:
            notes.add("Input paths not found", p, "path does not exist; skipped")
    seen, out = set(), []
    for f in files:
        a = os.path.abspath(f)
        if a not in seen:
            seen.add(a)
            out.append(f)
    for d in sorted(skipped_dirs):
        notes.add("Sub-folders with .jsonl files not read (run with --recursive to include)",
                  d, "")
    return out


def read_file(path, fidx, fname, notes, stats):
    recs = []
    st = Counter()
    try:
        fh = open(path, "rb")
    except OSError as e:
        notes.add("Files that could not be opened", fname, str(e.strerror or e))
        stats[fname] = st
        return recs
    with fh:
        for n, raw in enumerate(fh, 1):
            st["lines"] += 1
            where = "%s:L%d" % (fname, n)
            try:
                text = raw.decode("utf-8")
            except UnicodeDecodeError:
                text = raw.decode("utf-8", errors="replace")
                notes.add("Lines with invalid UTF-8 (decoded with replacement characters)",
                          where, "")
            if not text.strip():
                st["blank"] += 1
                continue
            try:
                obj = json.loads(text)
            except ValueError as e:
                st["broken"] += 1
                notes.add("Broken lines (not valid JSON)", where, str(e))
                continue
            if not isinstance(obj, dict):
                st["broken"] += 1
                notes.add("Lines that are JSON but not an object", where,
                          "JSON %s" % type(obj).__name__)
                continue
            st["parsed"] += 1
            recs.append(Rec(fidx, fname, n, obj))
    stats[fname] = st
    return recs


# --------------------------------------------------------------------------
# Record content helpers
# --------------------------------------------------------------------------

def blocks(rec):
    c = g(rec.obj, "message", "content")
    if isinstance(c, str):
        return [{"type": "text", "text": c}]
    if isinstance(c, list):
        return [b if isinstance(b, dict) else {"type": "_unknown", "value": b} for b in c]
    return []


def user_text(rec):
    parts = []
    for b in blocks(rec):
        t = b.get("type")
        if t == "text" and isinstance(b.get("text"), str):
            parts.append(b["text"])
        elif t == "image":
            parts.append("[image omitted]")
    return "\n".join(parts)


def has_tool_result(rec):
    return any(b.get("type") == "tool_result" for b in blocks(rec))


def result_text(b):
    c = b.get("content")
    if isinstance(c, str):
        return c
    if isinstance(c, list):
        out = []
        for x in c:
            if isinstance(x, dict) and x.get("type") == "text":
                out.append(to_text(x.get("text")))
            elif isinstance(x, dict):
                out.append("[%s block omitted]" % to_text(x.get("type")))
            else:
                out.append(to_text(x))
        return "\n".join(out)
    return to_text(c)


def scan_text_for_result(rec, b):
    text = result_text(b)
    tur = rec.obj.get("toolUseResult")
    if isinstance(tur, dict):
        for k in ("stdout", "stderr"):
            v = tur.get(k)
            if isinstance(v, str) and v and v not in text:
                text += "\n" + v
    return text


def failure_signals(text):
    hits = []
    for ln in text.split("\n"):
        if any(x.search(ln) for x in FAILURE_EXCLUSIONS):
            continue
        for label, rx in FAILURE_SIGNALS:
            if rx.search(ln):
                hits.append((label, ln))
                break
    return hits


def base_tool(name):
    return name if isinstance(name, str) else "unclassified"


# --------------------------------------------------------------------------
# Session analysis
# --------------------------------------------------------------------------

class Session(object):
    def __init__(self, key):
        self.key = key
        self.short = key[:8]
        self.recs = []
        self.files = []
        self.primary = None


def build_sessions(all_recs, file_order, notes):
    by_file = defaultdict(list)
    for r in all_recs:
        by_file[r.fname].append(r)
    sessions = OrderedDict()
    for fname in file_order:
        recs = by_file.get(fname, [])
        cnt = Counter(r.sid for r in recs if r.sid)
        if cnt:
            main = sorted(cnt.items(), key=lambda kv: (-kv[1], kv[0]))[0][0]
        else:
            main = "nosession-" + os.path.splitext(fname)[0]
        missing = [r for r in recs if not r.sid]
        for r in missing:
            r.sid = main
        if missing:
            tc = Counter(r.type or "(no type)" for r in missing)
            notes.add("Records without sessionId (attributed to the file's most common sessionId)",
                      "%s:L%d" % (fname, missing[0].line),
                      "%d records in %s, types: %s" % (
                          len(missing), fname,
                          ", ".join("%s=%d" % kv for kv in sorted(tc.items()))))
        for r in recs:
            s = sessions.get(r.sid)
            if s is None:
                s = sessions[r.sid] = Session(r.sid)
            s.recs.append(r)
    # file order inside a session: by first timestamp, then input order
    for s in sessions.values():
        first = OrderedDict()
        counts = Counter()
        for r in s.recs:
            counts[r.fname] += 1
            cur = first.get(r.fname)
            if r.fname not in first or (r.dt is not None and (cur is None or r.dt < cur)):
                first[r.fname] = r.dt
        far = datetime.max.replace(tzinfo=timezone.utc)
        s.files = sorted(first, key=lambda f: (first[f] or far, file_order.index(f)))
        rank = dict((f, i) for i, f in enumerate(s.files))
        s.recs.sort(key=lambda r: (rank[r.fname], r.line))
        s.primary = sorted(counts.items(),
                           key=lambda kv: (-kv[1], file_order.index(kv[0])))[0][0]
    # unique short ids
    keys = list(sessions)
    for n in (8, 12, 16, 24, 1000):
        shorts = Counter(k[:n] for k in keys)
        if all(v == 1 for v in shorts.values()):
            for k in keys:
                sessions[k].short = k[:n]
            break
    for s in sessions.values():
        for r in s.recs:
            r.cite = "%s:L%d" % (s.short, r.line)
            if r.fname != s.primary:
                r.cite += "@" + r.stem
    far = datetime.max.replace(tzinfo=timezone.utc)

    def skey(s):
        dts = [r.dt for r in s.recs if r.dt]
        return (min(dts) if dts else far, s.key)
    return sorted(sessions.values(), key=skey)


class Turn(object):
    def __init__(self, index, prompt, origin):
        self.index = index
        self.prompt = prompt
        self.origin = origin
        self.recs = []
        self.side_recs = []
        self.td = []            # (durationMs, cite)
        self.tok_main = zero_tokens()
        self.tok_side = zero_tokens()
        self.msgs = []          # message keys (main chain)
        self.models = set()
        self.tool_calls = 0
        self.tool_errors = 0
        self.signals = 0
        self.interrupts = []    # cites
        self.text_blocks = 0
        self.slash = None


def analyze_session(s, notes, include_thinking):
    A = {"session": s}
    main = [r for r in s.recs if not r.side]
    side = [r for r in s.recs if r.side]
    A["main"], A["side"] = main, side

    has_origin = any("turnOrigin" in r.obj for r in s.recs)
    A["has_origin"] = has_origin
    origin_vals = Counter()
    for r in s.recs:
        if "turnOrigin" in r.obj:
            origin_vals[to_text(r.obj.get("turnOrigin"))] += 1
    A["origin_vals"] = origin_vals

    def prompt_kind(r):
        if r.type != "user" or r.side:
            return None
        if has_origin:
            return "human" if r.obj.get("turnOrigin") == "human" and \
                user_text(r).strip() else None
        if r.obj.get("isMeta") or r.obj.get("isCompactSummary"):
            return None
        if has_tool_result(r):
            return None
        t = user_text(r).strip()
        if not t or INTERRUPT_RE.search(t) or t.startswith("<local-command-stdout>"):
            return None
        return "unclassified (no turnOrigin field in session; fallback rule)"

    # ---- turns
    turns = [Turn(0, None, None)]
    rec_turn = {}
    for r in main:
        k = prompt_kind(r)
        if k:
            turns.append(Turn(len(turns), r, k))
        turns[-1].recs.append(r)
        rec_turn[id(r)] = turns[-1]
    if not [r for r in turns[0].recs if r.type in ("user", "assistant", "system")]:
        for r in turns[0].recs:
            rec_turn.pop(id(r), None)
        turns.pop(0)
    A["turns"] = turns

    # sidechain records -> turn by timestamp window
    starts = []
    for t in turns:
        dts = [r.dt for r in t.recs if r.dt]
        starts.append(dts[0] if dts else None)
    valid = [(d, i) for i, d in enumerate(starts) if d is not None]
    vd = [d for d, _ in valid]
    for r in side:
        if not turns:
            rec_turn[id(r)] = None
            continue
        if r.dt is None or not vd:
            t = turns[0]
            if r.dt is None:
                notes.add("Sidechain records without a usable timestamp (assigned to the first turn)",
                          r.cite, "")
        else:
            pos = bisect_right(vd, r.dt) - 1
            t = turns[valid[max(pos, 0)][1]]
        t.side_recs.append(r)
        rec_turn[id(r)] = t
    A["rec_turn"] = rec_turn

    # sidechain groups
    groups = OrderedDict()
    for r in side:
        aid = r.obj.get("agentId")
        gk = ("agentId " + aid) if isinstance(aid, str) and aid else ("file " + r.fname)
        r.group = gk
        groups.setdefault(gk, []).append(r)
    A["groups"] = groups

    # ---- assistant messages (dedupe by message.id)
    msgs = OrderedDict()
    for r in s.recs:
        if r.type != "assistant":
            continue
        mid = g(r.obj, "message", "id")
        key = mid if isinstance(mid, str) and mid else "no-id@" + r.cite
        if not (isinstance(mid, str) and mid):
            notes.add("Assistant records without message.id (each counted once on its own)",
                      r.cite, "")
        msgs.setdefault(key, []).append(r)
    msg_info = OrderedDict()
    for key, rl in msgs.items():
        with_usage = [r for r in rl if isinstance(g(r.obj, "message", "usage"), dict)]
        usage = g(with_usage[-1].obj, "message", "usage") if with_usage else None
        if not with_usage:
            notes.add("Assistant messages without message.usage", rl[0].cite, key)
        distinct = set(json.dumps({k: g(r.obj, "message", "usage", src)
                                   for k, src in TOKEN_KEYS}, sort_keys=True)
                       for r in with_usage)
        if len(distinct) > 1:
            notes.add("message.id repeated with different usage values (last occurrence used)",
                      rl[-1].cite, "%s on %d lines" % (key, len(rl)))
        model = g(rl[0].obj, "message", "model")
        msg_info[key] = {"recs": rl, "usage": usage, "model":
                         model if isinstance(model, str) else "not found",
                         "side": rl[0].side, "turn": rec_turn.get(id(rl[0]))}
        t = rec_turn.get(id(rl[0]))
        if t is not None:
            if rl[0].side:
                add_usage(t.tok_side, usage)
            else:
                add_usage(t.tok_main, usage)
                t.msgs.append(key)
                t.models.add(msg_info[key]["model"])
    A["msgs"] = msg_info

    # ---- tool calls and results
    calls = OrderedDict()
    for r in s.recs:
        if r.type != "assistant":
            continue
        for b in blocks(r):
            if b.get("type") != "tool_use":
                continue
            tid = b.get("id")
            if not isinstance(tid, str):
                notes.add("tool_use blocks without id", r.cite, "")
                continue
            if tid in calls:
                notes.add("tool_use id seen more than once (first kept)", r.cite, tid)
                continue
            calls[tid] = {"rec": r, "name": base_tool(b.get("name")),
                          "input": b.get("input"), "results": []}
            t = rec_turn.get(id(r))
            if t is not None and not r.side:
                t.tool_calls += 1
    orphans = []
    results = []
    for r in s.recs:
        if r.type != "user":
            continue
        for b in blocks(r):
            if b.get("type") != "tool_result":
                continue
            tid = b.get("tool_use_id")
            c = calls.get(tid)
            res = {"rec": r, "block": b, "call": c, "tid": tid,
                   "is_error": b.get("is_error") is True}
            if c is None:
                orphans.append(res)
                notes.add("tool_result without a matching tool_use", r.cite, to_text(tid))
            else:
                c["results"].append(res)
            results.append(res)
    for tid, c in calls.items():
        if not c["results"]:
            notes.add("tool_use without a tool_result (no result found)", c["rec"].cite,
                      "%s %s" % (c["name"], tid))
    A["calls"], A["results"] = calls, results

    # failure signals and errors
    issues_err, issues_sig = [], []
    for res in results:
        r = res["rec"]
        name = res["call"]["name"] if res["call"] else "unclassified"
        t = rec_turn.get(id(r))
        if res["is_error"]:
            issues_err.append(res)
            if t is not None and not r.side:
                t.tool_errors += 1
            continue
        if name in CONTENT_TOOLS:
            continue
        hits = failure_signals(scan_text_for_result(r, res["block"]))
        if hits:
            res["signals"] = hits
            issues_sig.append(res)
            if t is not None and not r.side:
                t.signals += len(hits)
    A["issues_err"], A["issues_sig"] = issues_err, issues_sig

    # next / previous agent text per chain
    def chain_of(r):
        return "main" if not r.side else r.group
    chains = defaultdict(list)
    for r in s.recs:
        chains[chain_of(r)].append(r)
    nxt, prv = {}, {}
    for ck, rl in chains.items():
        last = None
        for r in rl:
            if r.type == "assistant":
                txt = "\n".join(b.get("text", "") for b in blocks(r)
                                if b.get("type") == "text" and isinstance(b.get("text"), str))
                if txt.strip():
                    last = (txt, r.cite)
            prv[id(r)] = last
        upcoming = None
        for r in reversed(rl):
            nxt[id(r)] = upcoming
            if r.type == "assistant":
                txt = "\n".join(b.get("text", "") for b in blocks(r)
                                if b.get("type") == "text" and isinstance(b.get("text"), str))
                if txt.strip():
                    upcoming = (txt, r.cite)
    A["next_text"], A["prev_text"] = nxt, prv

    # ---- per-record facts
    api_errors, sys_notices, compactions, td_all = [], [], [], []
    slash, prompts, interrupts, summaries, meta = [], [], [], [], []
    thinking = 0
    cost = []
    setup = OrderedDict((f, []) for f in SETUP_FIELDS + ["model (main chain)", "effort (main chain)"])
    attach, misc = [], defaultdict(list)
    last_val = {}
    unknown_types = Counter()
    sys_subtypes = Counter()
    for r in s.recs:
        o = r.obj
        t = rec_turn.get(id(r))
        try:
            if r.type is None:
                notes.add("Records without a type field", r.cite, "")
            elif r.type not in KNOWN_TYPES:
                unknown_types[r.type] += 1
                if unknown_types[r.type] == 1:
                    notes.add("Records with an unknown type (counted, not analyzed)",
                              r.cite, r.type)
            if r.ts is None and r.type in ("user", "assistant", "system"):
                notes.add("user/assistant/system records without timestamp", r.cite, "")
            elif r.ts is not None and r.dt is None:
                notes.add("Timestamps that could not be parsed", r.cite, r.ts)
            if not r.side:
                for f in SETUP_FIELDS:
                    if f in o:
                        v = to_text(o.get(f))
                        if last_val.get(f) != v:
                            setup[f].append((v, r.cite))
                            last_val[f] = v
                if r.type == "assistant":
                    m = g(o, "message", "model")
                    if isinstance(m, str) and m != "<synthetic>":
                        if last_val.get("_model") != m:
                            setup["model (main chain)"].append((m, r.cite))
                            last_val["_model"] = m
                    ef = o.get("effort")
                    if isinstance(ef, str) and last_val.get("_effort") != ef:
                        setup["effort (main chain)"].append((ef, r.cite))
                        last_val["_effort"] = ef
            if r.type == "assistant":
                for b in blocks(r):
                    if b.get("type") in ("thinking", "redacted_thinking"):
                        thinking += 1
                    if b.get("type") == "text" and t is not None and not r.side:
                        t.text_blocks += 1
                if o.get("isApiErrorMessage") is True or \
                        g(o, "message", "model") == "<synthetic>":
                    txt = "\n".join(to_text(b.get("text")) for b in blocks(r)
                                    if b.get("type") == "text")
                    api_errors.append((r, txt))
            elif r.type == "user":
                txt = user_text(r)
                if o.get("isMeta") is True:
                    meta.append((r, "isMeta"))
                elif o.get("isCompactSummary") is True:
                    meta.append((r, "isCompactSummary"))
                if INTERRUPT_RE.search(txt):
                    interrupts.append((r, txt))
                    if t is not None:
                        t.interrupts.append(r.cite)
                tur = o.get("toolUseResult")
                if isinstance(tur, dict) and tur.get("interrupted") is True:
                    interrupts.append((r, "toolUseResult.interrupted: true"))
                    if t is not None:
                        t.interrupts.append(r.cite)
                cm = CMD_NAME_RE.search(txt)
                if cm:
                    am = CMD_ARGS_RE.search(txt)
                    slash.append((r, cm.group(1).strip(),
                                  am.group(1).strip() if am else ""))
                    if t is not None and t.prompt is r:
                        t.slash = cm.group(1).strip()
                if t is not None and t.prompt is r:
                    prompts.append((r, t))
            elif r.type == "system":
                st = o.get("subtype")
                sys_subtypes[to_text(st) if st is not None else "(none)"] += 1
                if st == "turn_duration":
                    d = o.get("durationMs")
                    td_all.append((d, r))
                    if t is not None and not r.side:
                        t.td.append((d, r.cite))
                elif st == "compact_boundary":
                    compactions.append(r)
                elif st == "api_error":
                    api_errors.append((r, to_text(o.get("error") or o.get("content"))))
                sc_txt = o.get("content")
                if isinstance(sc_txt, str):
                    cm = CMD_NAME_RE.search(sc_txt)
                    if cm:
                        am = CMD_ARGS_RE.search(sc_txt)
                        slash.append((r, cm.group(1).strip(), am.group(1).strip() if am else ""))
                lvl = o.get("level")
                if lvl in ("error", "warning") and st != "api_error":
                    sys_notices.append(r)
            elif r.type == "summary":
                summaries.append(r)
            elif r.type == "cost-state":
                cost.append(r)
            elif r.type == "attachment":
                a = o.get("attachment")
                if isinstance(a, dict):
                    attach.append((r, to_text(a.get("type")), a))
            elif r.type in ("tools-used", "derived-from", "mode", "permission-mode", "api-request-blob"):
                misc[r.type].append(r)
        except Exception as e:  # never stop on one odd record
            notes.add("Records that raised a processing error (skipped)", r.cite,
                      "%s: %s" % (type(e).__name__, e))
    if not has_origin:
        notes.add("Sessions without any turnOrigin field (human prompts found by fallback rule, "
                  "marked unclassified)", s.recs[0].cite if s.recs else s.short, "")
    for t in turns:
        if t.prompt is not None and not t.td:
            notes.add("Turns without a turn_duration record (active time not recorded)",
                      t.prompt.cite, "turn %d%s" % (
                          t.index, ", interrupted" if t.interrupts else ""))
        if len(t.td) > 1:
            notes.add("Turns with more than one turn_duration record (values summed)",
                      t.td[0][1], "turn %d: %d records" % (t.index, len(t.td)))
    A.update(api_errors=api_errors, sys_notices=sys_notices, compactions=compactions,
             td_all=td_all, slash=slash, prompts=prompts, interrupts=interrupts,
             summaries=summaries, meta=meta, thinking=thinking, cost=cost,
             setup=setup, unknown_types=unknown_types, sys_subtypes=sys_subtypes,
             attach=attach, misc=misc)
    if not cost:
        notes.add("Sessions without a cost-state record (runtime, cost and model usage not found)",
                  s.recs[0].cite if s.recs else s.short, "")
    return A


def cost_payload(obj):
    keys = ("totalDuration", "totalAPIDuration", "totalToolDuration",
            "totalCostUSD", "modelUsage")
    if any(k in obj for k in keys):
        return obj, "record top level"
    for k in sorted(obj):
        v = obj[k]
        if isinstance(v, dict) and any(x in v for x in keys):
            return v, "field %s" % icode(k)
    return {}, "not found"


MU_MAP = [("input", ("inputTokens", "input_tokens")),
          ("output", ("outputTokens", "output_tokens")),
          ("cache_write", ("cacheCreationInputTokens", "cache_creation_input_tokens")),
          ("cache_read", ("cacheReadInputTokens", "cache_read_input_tokens")),
          ("cost", ("costUSD", "cost_usd"))]


# --------------------------------------------------------------------------
# Run-level analysis (fixed rules)
# --------------------------------------------------------------------------

TEST_SEG_RE = re.compile(
    r"^(?:npx\s+(?:--yes\s+)?|pnpm\s+(?:exec\s+)?|yarn\s+)?(?:jest|vitest(?:\s+run)?|pytest|"
    r"python3?\s+-m\s+pytest|mocha|playwright\s+test|node\s+--test|"
    r"(?:npm|pnpm|yarn)\s+(?:run\s+)?test(?::[\w:-]+)?|npm\s+t|go\s+test|cargo\s+test)(?![\w-])")


def cmd_segments(cmd):
    """Split a shell command into simple commands, dropping leading env assignments,
    `time`, `timeout N`, `(` and `cd` segments."""
    out = []
    for seg in re.split(r"&&|\|\||;|\||\n|\$\(|`", cmd):
        seg = seg.strip().lstrip("({").strip()
        while True:
            m = re.match(r"^(?:[A-Za-z_][A-Za-z0-9_]*=\S*\s+|time\s+|timeout\s+\S+\s+|exec\s+|sudo\s+)", seg)
            if not m:
                break
            seg = seg[m.end():]
        if seg:
            out.append(seg)
    return out


class _SegRe(object):
    """Matches when any simple command of the text starts with a test runner."""
    def search(self, cmd):
        return any(TEST_SEG_RE.match(sg) for sg in cmd_segments(cmd or ""))


TEST_CMD_RE = _SegRe()
INSTALL_CMD_RE = re.compile(
    r"\b(?:(?:npm|pnpm|yarn)\s+(?:install|i|ci|add)\b|npx\s+expo\s+install|expo\s+install|"
    r"pip3?\s+install|apt(?:-get)?\s+install|brew\s+install)")
SCAFFOLD_RE = re.compile(
    r"\b(?:create-[\w-]+(?:@[\w.-]+)?|npm\s+create\s+[\w@/.-]+|npm\s+init\s+[\w@/.-]+|"
    r"django-admin\s+startproject|rails\s+new|cargo\s+new|dotnet\s+new\s+\w+)")
BROWSER_RE = re.compile(r"\b(?:playwright-cli|playwright\s+test|npx\s+playwright|puppeteer|"
                        r"chromium|chrome-headless|selenium|cypress)\b", re.I)
TASK_ID_RE = re.compile(r"\b(?:T|PRE|B|TASK)-\d{2,4}\b")
REVIEW_RE = re.compile(r"(?i)review")

# Issue categories: the first rule that matches decides. (category, label, output regex,
# command regex or None). A rule with a command regex needs both to match.
ISSUE_RULES = [
    ("timeout-or-interrupt", "timeout or interrupt text",
     re.compile(r"(?i)timed out|Timeout \d+ ?ms exceeded|ETIMEDOUT|\[Request interrupted|"
                r"interrupted by user|toolUseResult\.interrupted"), None),
    ("tool-error", "exit code 144", re.compile(r"\bExit code 144\b"), None),
    ("environment-or-container", "missing system library or command",
     re.compile(r"(?m)error while loading shared libraries|: command not found|: not found\s*$|"
                r"\bENOSPC\b|No space left|out of memory|JavaScript heap"), None),
    ("test-failure", "failing test summary in a test command",
     re.compile(r"(?m)(?<![\w.])[1-9]\d*\s+(?:failed|failing)\b|^\s*FAIL\b|ℹ fail [1-9]|✕|"
                r"AssertionError|expect\(received\)"), TEST_CMD_RE),
    ("test-failure", "failing test summary",
     re.compile(r"(?m)^\s*Tests:.*\b[1-9]\d* failed|ℹ fail [1-9]\d*"), None),
    ("type-or-compile-error", "compiler or syntax error",
     re.compile(r"\berror TS\d+|\bSyntaxError\b|Compilation failed|Failed to compile|"
                r"[Bb]uild failed"), None),
    ("permission-or-guard-block", "permission or guard text",
     re.compile(r"\bEACCES\b|\bEPERM\b|[Pp]ermission denied|Operation not permitted|"
                r"denied by|blocked by|requires approval"), None),
    ("dependency-or-install", "package-manager error text",
     re.compile(r"npm (?:ERR!|error)|\bERESOLVE\b|\bEUSAGE\b|Cannot find module|"
                r"MODULE_NOT_FOUND|ERR_PNPM|from lock file|peer dep"), None),
    ("wrong-file-or-path", "missing file or path",
     re.compile(r"No such file or directory|\bENOENT\b|cannot access|cannot stat|"
                r"does not exist|not found at"), None),
    ("runtime-error", "runtime exception",
     re.compile(r"(?m)\b(?:TypeError|ReferenceError|RangeError|Uncaught)\b|"
                r"Traceback \(most recent|^panic:|^\s*Error:"), None),
    ("tool-error", "command usage error",
     re.compile(r"(?m)unexpected argument|invalid option|unrecognized option|unknown option|"
                r"^\s*Usage: "), None),
    ("tool-error", "tool reported an error",
     re.compile(r"(?m)^\s*#{1,6}\s*Error\b|\bExit code [1-9]\d*|exited with code [1-9]"), None),
]


def classify_issue(cmd, out):
    for cat, label, orx, crx in ISSUE_RULES:
        if crx is not None and not (cmd and crx.search(cmd)):
            continue
        if orx.search(out or ""):
            return cat, label
    return "unclassified", "no rule matched"


def parse_tests(text):
    """Return list of (runner, passed, failed) summaries found in test output."""
    out = []
    for m in re.finditer(r"(?m)^\s*Tests(?::|\s{2,})\s*(.*)$", text):
        line = m.group(1)
        f = re.search(r"(\d+)\s+failed", line)
        p = re.search(r"(\d+)\s+passed", line)
        if f or p:
            out.append(("jest/vitest", int(p.group(1)) if p else 0, int(f.group(1)) if f else 0))
    ps = re.findall(r"ℹ pass (\d+)", text)
    fs = re.findall(r"ℹ fail (\d+)", text)
    if ps or fs:
        out.append(("node:test", int(ps[-1]) if ps else 0, int(fs[-1]) if fs else 0))
    for m in re.finditer(r"(?m)^=+ (.*?) in [\d.]+s", text):
        f = re.search(r"(\d+) failed", m.group(1))
        p = re.search(r"(\d+) passed", m.group(1))
        if f or p:
            out.append(("pytest", int(p.group(1)) if p else 0, int(f.group(1)) if f else 0))
    if not out:
        p = re.findall(r"(?m)^\s+(\d+) passed\b", text)
        f = re.findall(r"(?m)^\s+(\d+) failed\b", text)
        if p or f:
            out.append(("playwright/other", int(p[-1]) if p else 0, int(f[-1]) if f else 0))
    return out


WRITE_PATTERNS = [
    ("cat heredoc", re.compile(r"\bcat\s+>{1,2}\s*([^\s;&|<>]+)\s*<<")),
    ("tee", re.compile(r"\btee\s+(?:-a\s+)?([^\s;&|<>]+)")),
    ("echo/printf redirect", re.compile(r"\b(?:echo|printf)\b[^\n|;&]*?>{1,2}\s*([^\s;&|<>]+)")),
    ("sed -i", re.compile(r"\bsed\s+-i(?:\s+-E)?\s+(?:\"[^\"]*\"|'[^']*')\s+([^\s;&|<>]+)")),
    ("python open(..., 'w')", re.compile(r"\bp\s*=\s*['\"]([^'\"]+)['\"]\s*;\s*s\s*=\s*open\(p\)")),
    ("python open(..., 'w')", re.compile(r"open\(\s*['\"]([^'\"]+)['\"]\s*,\s*['\"][wa]")),
]


HEREDOC_RE = re.compile(r"<<-?\s*(['\"]?)([A-Za-z_][A-Za-z0-9_]*)\1[^\n]*\n(.*?)\n\s*\2\s*(?=\n|$)", re.S)


def strip_file_heredocs(cmd):
    """Blank out bodies of heredocs that feed a file (cat > f, tee f); bodies fed to an
    interpreter (python, node ...) are kept because they may write files themselves."""
    def repl(m):
        head = cmd[max(0, cmd.rfind("\n", 0, m.start()) + 1):m.start()]
        if re.search(r"\b(?:cat|tee)\b", head):
            return m.group(0)[:m.start(3) - m.start()] + "\n" * m.group(3).count("\n") + \
                m.group(0)[m.end(3) - m.start():]
        return m.group(0)
    return HEREDOC_RE.sub(repl, cmd)


def resolve_path(path, cmd_before, cwd):
    """Rule: the last `cd <dir>` earlier in the same command, else the record's cwd."""
    if path.startswith("/") or path.startswith("~"):
        return posixpath.normpath(path)
    base = cwd if isinstance(cwd, str) else ""
    for m in re.finditer(r"(?:^|[\s;&|(])cd\s+([^\s;&|)]+)", cmd_before):
        d = m.group(1)
        if d.startswith("$") or d == "-":
            continue
        base = d if d.startswith("/") else posixpath.join(base, d)
    return posixpath.normpath(posixpath.join(base, path)) if base else path


def bash_writes(cmd, cwd=None):
    found = []
    scan = strip_file_heredocs(cmd)
    for label, rx in WRITE_PATTERNS:
        for m in rx.finditer(scan):
            path = m.group(1)
            if path.startswith("/dev/") or path in ("&1", "&2") or path.startswith("$"):
                continue
            found.append((resolve_path(path, scan[:m.start()], cwd), label))
    return found


def find_package_jsons(text):
    """JSON objects starting at a line start that hold dependencies."""
    res = []
    dec = json.JSONDecoder()
    for m in re.finditer(r"(?m)^\{", text):
        try:
            obj, _ = dec.raw_decode(text, m.start())
        except ValueError:
            continue
        if isinstance(obj, dict) and ("dependencies" in obj or "devDependencies" in obj):
            res.append(obj)
    return res


def install_args(cmd):
    pk = []
    for seg in re.split(r"&&|\|\||;|\|", cmd):
        m = re.search(r"\b(?:(?:npm|pnpm|yarn)\s+(?:install|i|add)|npx\s+expo\s+install|"
                      r"expo\s+install|pip3?\s+install)\s+(.*)$", seg.strip())
        if not m:
            continue
        for tok in m.group(1).split():
            if tok.startswith("-") or tok in ("2>&1",) or ">" in tok:
                if tok.startswith("-"):
                    continue
                break
            pk.append(tok)
    return pk


def strings_in(o):
    if isinstance(o, str):
        return [o]
    if isinstance(o, dict):
        return [x for k in sorted(o) for x in strings_in(o[k])]
    if isinstance(o, list):
        return [x for v in o for x in strings_in(v)]
    return []


def analyze_run(sessions, analyses):
    R = {"bash": [], "issues": [], "tests": [], "writes": [], "pkgjson": [], "installs": [],
         "scaffold": [], "node_versions": [], "skill_calls": [], "skill_reads": [],
         "skill_cli": [], "skill_attr": OrderedDict(), "skill_inject": [], "skill_mentions": [],
         "browser": [], "subagents": [], "batches": [], "tasks": [], "task_rule": "",
         "available_skills": OrderedDict(), "hooks": [], "hook_ctx": [], "tools_avail": [],
         "agent_types": [], "mcp": [], "instr_files": [], "perm": Counter(), "derived": [],
         "models_req": Counter(), "call_task": {}, "hook_sent": []}
    skill_names = set()
    for s in sessions:
        A = analyses[s.key]
        for r, at, a in A["attach"]:
            if at == "skill_listing" and isinstance(a.get("names"), list):
                R["available_skills"].setdefault(s.key, []).append((r, a.get("names"),
                                                                     a.get("skillCount")))
                skill_names.update(x for x in a["names"] if isinstance(x, str))
            elif at == "hook_success":
                R["hooks"].append((r, a))
            elif at == "hook_additional_context":
                R["hook_ctx"].append((r, a))
            elif at == "agent_listing_delta":
                R["agent_types"].append((r, a.get("addedTypes"), a.get("removedTypes")))
            elif at == "mcp_instructions_delta":
                R["mcp"].append((r, a.get("addedNames"), a.get("removedNames")))
            elif at == "instructions" and isinstance(a.get("files"), list):
                for fobj in a["files"]:
                    if isinstance(fobj, dict):
                        R["instr_files"].append((r, fobj.get("path"), fobj.get("type")))
        for r in A["misc"].get("tools-used", []):
            R["tools_avail"].append((r, r.obj.get("tools")))
        for r in A["misc"].get("derived-from", []):
            R["derived"].append((r, r.obj.get("sessions")))
        for r in s.recs:
            pd = r.obj.get("permissionDecision")
            if isinstance(pd, dict):
                R["perm"][(to_text(pd.get("decision")), to_text(pd.get("reasonType")) or "none")] += 1
            if r.type == "assistant" and not r.side:
                rm = r.obj.get("requestedModel")
                if isinstance(rm, str):
                    R["models_req"][rm] += 1
        for tid, c in A["calls"].items():
            for nm in (g(c, "input", "skill"),):
                if isinstance(nm, str):
                    skill_names.add(nm)
    called = set()
    for s in sessions:
        for tid, c in analyses[s.key]["calls"].items():
            if c["name"] in SKILL_TOOLS and isinstance(g(c, "input", "skill"), str):
                called.add(g(c, "input", "skill"))
    # Plain names (no plugin prefix) count only if they contain "-" or were called through the
    # Skill tool, so that names such as "run", "loop" or "init" do not match ordinary words.
    distinctive = set(n for n in skill_names if ":" in n or "-" in n or n in called)
    plain_skills = sorted(n for n in distinctive if ":" not in n)

    # Plugin names: skill-name prefixes, `/plugin install X@Y`, "X@Y": true in tool output.
    plugins = set(n.split(":", 1)[0] for n in skill_names if ":" in n)
    for s in sessions:
        A = analyses[s.key]
        for r, n, a in A["slash"]:
            if n == "/plugin":
                m = re.match(r"\s*install\s+([\w.-]+)", a)
                if m:
                    plugins.add(m.group(1))
        for res in A["results"]:
            for m in re.finditer(r'"([\w.-]+)@[\w.-]+"\s*:\s*true', result_text(res["block"])):
                plugins.add(m.group(1))
    plugins = set(p_ for p_ in plugins if len(p_) >= 4)
    R["plugins"] = sorted(plugins)
    name_res = [(n, re.compile(r"(?<![\w-])%s(?![\w-])" % re.escape(n), re.I))
                for n in sorted(distinctive | plugins)]

    def names_in(text):
        return [n for n, rx in name_res if rx.search(text or "")]

    # Hook outputs (hook_success, hook_additional_context): only names and the first line are kept.
    R["hook_named"] = []
    for s in sessions:
        A = analyses[s.key]
        for r, at, a in A["attach"]:
            if at not in ("hook_success", "hook_additional_context"):
                continue
            txt = to_text(a.get("content")) + "\n" + to_text(a.get("stdout"))
            first = next((ln.strip() for ln in to_text(a.get("content") or a.get("stdout")).split("\n")
                          if ln.strip()), "")
            src = a.get("content") if at == "hook_additional_context" else (a.get("content") or a.get("stdout"))
            fp = next((ln.strip() for ln in (src if isinstance(src, list) else [to_text(src)])
                       for ln in to_text(ln).split("\n") if len(ln.strip()) >= 20), "")[:60]
            R["hook_named"].append({"rec": r, "kind": at, "hook": to_text(a.get("hookName")), "fp": fp,
                                    "event": to_text(a.get("hookEvent")),
                                    "command": to_text(a.get("command")), "first": first,
                                    "chars": len(txt.strip()), "names": names_in(txt),
                                    "exit": a.get("exitCode"), "ms": a.get("durationMs")})
        # Hook text that appears in what was sent to the model (api-request-blob records):
        # the first line of 20+ characters of each hook's added text (cut to 60) must occur there.
        blobs = [(r, "\n".join(strings_in(r.obj.get("message")))) for r in A["misc"].get("api-request-blob", [])]
        for h in [x for x in R["hook_named"] if x["rec"] in s.recs]:
            h["sent"] = [r for r, txt in blobs if h["fp"] and h["fp"] in txt]
            for r in h["sent"][:1]:
                R["hook_sent"].append({"rec": r, "hook": h["hook"], "names": h["names"], "from": h["rec"]})

    def short_skill_forms(n):
        forms = [n]
        if ":" in n:
            tail = n.split(":", 1)[1]
            if "-" in tail and len(tail) >= 8:
                forms.append(tail)
        return forms

    mention_res = []
    for n in sorted(distinctive):
        forms = short_skill_forms(n)
        mention_res.append((n, re.compile(r"(?<![\w:/.-])(?:%s)(?![\w-])" %
                                          "|".join(re.escape(f) for f in forms))))

    issue_no = 0
    for s in sessions:
        A = analyses[s.key]
        # skill attribution per message id
        for k, mi in A["msgs"].items():
            sk = mi["recs"][0].obj.get("attributionSkill")
            if isinstance(sk, str) and sk:
                d = R["skill_attr"].setdefault(sk, {"msgs": 0, "tok": zero_tokens(), "first": None,
                                                    "last": None})
                d["msgs"] += 1
                add_usage(d["tok"], mi["usage"])
                d["first"] = d["first"] or mi["recs"][0].cite
                d["last"] = mi["recs"][-1].cite
        for r in s.recs:
            inv = r.obj.get("invokedSkill") if r.type == "user" else None
            if isinstance(inv, dict):
                R["skill_inject"].append((r, inv.get("name"), inv.get("path")))
            if r.type == "assistant":
                txt = "\n".join(to_text(b.get("text")) for b in blocks(r) if b.get("type") == "text")
                if txt.strip():
                    for n, rx in mention_res:
                        if rx.search(txt):
                            R["skill_mentions"].append((r, n, txt))
        # subagent calls and batches
        by_msg = OrderedDict()
        for tid, c in A["calls"].items():
            if c["name"] in SUBAGENT_TOOLS:
                R["subagents"].append((s, c))
                mid = g(c["rec"].obj, "message", "id") or c["rec"].cite
                by_msg.setdefault(mid, []).append(c)
        for mid, cl in by_msg.items():
            if len(cl) >= 2:
                R["batches"].append((s, cl))
        # tool calls
        for tid, c in A["calls"].items():
            r = c["rec"]
            inp = c["input"] if isinstance(c["input"], dict) else {}
            res = c["results"][0] if c["results"] else None
            out = scan_text_for_result(res["rec"], res["block"]) if res else ""
            if c["name"] in SKILL_TOOLS:
                R["skill_calls"].append((s, c))
            if c["name"] == "Read":
                fp = to_text(inp.get("file_path"))
                if "SKILL.md" in fp or "/skills/" in fp:
                    R["skill_reads"].append((c, "Read", fp))
            if c["name"] in ("Write", "Edit", "MultiEdit", "NotebookEdit"):
                fp = inp.get("file_path") or inp.get("notebook_path")
                if isinstance(fp, str):
                    R["writes"].append((c, resolve_path(fp, "", r.obj.get("cwd")), c["name"] + " tool"))
                    if c["name"] == "Write" and fp.endswith("package.json"):
                        try:
                            obj = json.loads(to_text(inp.get("content")))
                            if isinstance(obj, dict):
                                R["pkgjson"].append((c, obj, "Write tool content"))
                        except ValueError:
                            pass
            if c["name"].startswith("mcp__") and re.search(r"(?i)playwright|browser|chrome",
                                                           c["name"]):
                R["browser"].append((c, c["name"]))
            if c["name"] != "Bash":
                continue
            cmd = to_text(inp.get("command"))
            R["bash"].append((s, c, cmd, res, out))
            if "SKILL.md" in cmd or re.search(r"[/.]skills/", cmd) or ".claude/plugins" in cmd:
                R["skill_reads"].append((c, "Bash", cmd))
            segs = cmd_segments(cmd)
            for n in plain_skills:
                if any(re.match(r"%s(?![\w-])" % re.escape(n), sg) for sg in segs):
                    R["skill_cli"].append((c, n, cmd))
            if BROWSER_RE.search(cmd):
                R["browser"].append((c, "Bash"))
            for path, how in bash_writes(cmd, r.obj.get("cwd")):
                R["writes"].append((c, path, how))
            for obj in find_package_jsons(cmd):
                R["pkgjson"].append((c, obj, "package.json in command text"))
            if res:
                for obj in find_package_jsons(out):
                    R["pkgjson"].append((c, obj, "package.json in command output"))
            if INSTALL_CMD_RE.search(cmd):
                R["installs"].append((c, cmd, install_args(cmd)))
            for m in SCAFFOLD_RE.finditer(cmd):
                R["scaffold"].append((c, m.group(0)))
            if re.search(r"\bnode\s+(?:-v|--version)\b", cmd) and res:
                mv = re.search(r"(?m)^v(\d+\.\d+\.\d+)\s*$", out)
                if mv:
                    R["node_versions"].append((res["rec"], mv.group(1)))
            if TEST_CMD_RE.search(cmd):
                summ = parse_tests(out) if res else []
                if res is None:
                    outcome = "no result found"
                elif res["is_error"] or any(f > 0 for _, _, f in summ):
                    outcome = "failures"
                elif summ:
                    outcome = "pass"
                else:
                    outcome = "no outcome found"
                R["tests"].append((s, c, cmd, res, summ, outcome))
        # issues
        for res in A["results"]:
            sig = res.get("signals")
            if not res["is_error"] and not sig:
                continue
            c = res["call"]
            cmd = to_text(g(c, "input", "command")) if c else ""
            out = scan_text_for_result(res["rec"], res["block"])
            cat, label = classify_issue(cmd, out)
            if res["is_error"] and cat == "unclassified":
                cat, label = "tool-error", "is_error true, no other rule matched"
            first = sig[0][1] if sig else next((ln for ln in out.split("\n") if ln.strip()), "")
            R["issues"].append({"s": s, "rec": res["rec"], "call": c, "cat": cat, "rule": label,
                                "kind": "is_error" if res["is_error"] else "failure signal",
                                "line": first, "cmd": cmd, "res": res})
        for r, txt in A["api_errors"]:
            R["issues"].append({"s": s, "rec": r, "call": None, "cat": "api-error",
                                "rule": "API error record", "kind": "API error",
                                "line": txt, "cmd": "", "res": None})
        for r, txt in A["interrupts"]:
            R["issues"].append({"s": s, "rec": r, "call": None, "cat": "timeout-or-interrupt",
                                "rule": "interrupt marker", "kind": "interruption",
                                "line": txt, "cmd": "", "res": None})
    # chronological order of issues, then number them
    order = {}
    for si, s in enumerate(sessions):
        for i, r in enumerate(s.recs):
            order[id(r)] = (si, i)
    R["issues"].sort(key=lambda it: order.get(id(it["rec"]), (0, 0)))
    for it in R["issues"]:
        issue_no += 1
        it["id"] = "I-%02d" % issue_no

    # ---- tasks
    work_calls = list(R["subagents"])
    rec_task = {}
    if work_calls:
        R["task_rule"] = ("Each Task/Agent tool call is one task. Its records are the call, its result and the "
                          "sidechain records linked through toolUseResult.agentId.")
        for n, (s, c) in enumerate(work_calls, 1):
            A = analyses[s.key]
            inp = c["input"] if isinstance(c["input"], dict) else {}
            ids = sorted(set(TASK_ID_RE.findall(to_text(inp.get("description")) + " " +
                                                to_text(inp.get("prompt"))[:400])))
            # The call's own record is left out: several calls can share one assistant record.
            recs = [res["rec"] for res in c["results"]]
            for res in c["results"]:
                aid = g(res["rec"].obj, "toolUseResult", "agentId")
                if isinstance(aid, str):
                    recs += A["groups"].get("agentId " + aid, [])
            t = {"id": "S-%02d" % n, "ids": ids, "s": s, "call": c, "recs": recs,
                 "label": to_text(inp.get("description")), "type": to_text(inp.get("subagent_type")),
                 "model": to_text(inp.get("model")) or "not set", "start": c["rec"],
                 "end": c["results"][-1]["rec"] if c["results"] else None,
                 "active": g(c["results"][0]["rec"].obj, "toolUseResult", "totalDurationMs")
                 if c["results"] else None}
            R["tasks"].append(t)
            R["call_task"][id(c)] = t["id"]
    else:
        R["task_rule"] = ("No subagent (Task/Agent) calls found, so each human prompt that is not a "
                          "slash command is one task, with all records of its turn.")
        n = 0
        for s in sessions:
            for t in analyses[s.key]["turns"]:
                if t.prompt is None or t.slash:
                    continue
                n += 1
                dts = [r for r in t.recs if r.dt]
                good = [d for d, c in t.td if isinstance(d, (int, float)) and not isinstance(d, bool)]
                R["tasks"].append({"id": "P-%02d" % n, "ids": [], "s": s, "call": None,
                                   "recs": t.recs + t.side_recs,
                                   "label": one_line(user_text(t.prompt), 120), "type": "human prompt",
                                   "model": ", ".join(sorted(t.models)) or "not found",
                                   "start": t.prompt, "end": dts[-1] if dts else None,
                                   "active": sum(good) if good else None, "turn": t})
    for t in R["tasks"]:
        for r in t["recs"]:
            rec_task.setdefault(id(r), t["id"])
    R["rec_task"] = rec_task
    R["mention_rule"] = ("names with a plugin prefix (also the part after the colon if it has a "
                         "hyphen), names with a hyphen, and other names only if called through "
                         "the Skill tool")
    return R


def task_metrics(t, R, analyses):
    ids = set(id(r) for r in t["recs"])
    m = Counter()
    A = analyses[t["s"].key]
    tk = zero_tokens()
    for k, mi in A["msgs"].items():
        if id(mi["recs"][0]) in ids:
            add_usage(tk, mi["usage"])
            m["api_messages"] += 1
    for tid, c in A["calls"].items():
        if id(c["rec"]) in ids and not (t["call"] is not None and c["rec"] is t["call"]["rec"]):
            m["tool_calls"] += 1
    for s, c, cmd, res, out in R["bash"]:
        if id(c["rec"]) in ids:
            m["bash"] += 1
            if res and res["is_error"]:
                m["bash_err"] += 1
    for it in R["issues"]:
        if id(it["rec"]) in ids:
            m["issues"] += 1
    for s, c, cmd, res, summ, outcome in R["tests"]:
        if id(c["rec"]) in ids:
            m["tests"] += 1
            m["tests_" + outcome] += 1
    for s, c in R["skill_calls"]:
        if id(c["rec"]) in ids:
            m["skills"] += 1
    m["writes"] = len(set(p for c, p, h in R["writes"] if id(c["rec"]) in ids))
    return m, tk


# --------------------------------------------------------------------------
# Rendering
# --------------------------------------------------------------------------

def cites(lst, limit):
    lst = [c for c in lst if c]
    if not lst:
        return "none"
    if limit and len(lst) > limit:
        return ", ".join(icode(c) for c in lst[:limit]) + " (+%d more)" % (len(lst) - limit)
    return ", ".join(icode(c) for c in lst)


def render_input(name, inp, maxc):
    out = []
    if not isinstance(inp, dict):
        out.append("- input: " + (icode(clean(to_text(inp))) if inp is not None
                                  else "not found"))
        return out
    order = TOOL_FIELD_ORDER.get(name, [])
    keys = [k for k in order if k in inp] + sorted(k for k in inp if k not in order)
    for k in keys:
        if k.lower() in SYSTEM_PROMPT_KEYS:
            out.append("- %s: [omitted: system prompt]" % k)
            continue
        v = clean(to_text(inp[k]))
        if "\n" in v or len(v) > 160:
            out.append("- %s:" % k)
            out.append("")
            out.append(fence(trunc(v, maxc)))
            out.append("")
        else:
            out.append("- %s: %s" % (k, icode(v) if v else "(empty)"))
    if not keys:
        out.append("- input: (empty)")
    return out


def tok_cells(t):
    return [num(t["input"]), num(t["output"]), num(t["cache_write"]), num(t["cache_read"])]


def hms(rec):
    if rec is None or not rec.ts:
        return "--:--:--"
    m = re.search(r"T(\d{2}:\d{2}:\d{2})", rec.ts)
    return m.group(1) if m else rec.ts


def call_summary(c):
    inp = c["input"] if isinstance(c["input"], dict) else {}
    n = c["name"]
    if n == "Bash":
        d = to_text(inp.get("description"))
        return (d + " — " if d else "") + icode(clean(one_line(to_text(inp.get("command")), 160)))
    for k in ("file_path", "skill", "pattern", "url", "query", "description"):
        if inp.get(k):
            return "%s %s" % (k, icode(clean(one_line(to_text(inp[k]), 160))))
    return icode(clean(one_line(to_text(inp), 160))) if inp else ""


def result_summary(res):
    out = result_text(res["block"])
    sig = res.get("signals")
    if sig:
        ln = sig[0][1]
        return icode(clean(one_line(ln, 140)))
    lines = [x for x in out.split("\n") if x.strip()]
    if not lines:
        return "(no output)"
    return "%d line%s, last: %s" % (len(lines), "" if len(lines) == 1 else "s",
                                     icode(clean(one_line(lines[-1], 120))))


# --------------------------------------------------------------------------
# Phases (setup / earlier attempt / run) and skill usage
# --------------------------------------------------------------------------

PHASES = ["setup", "earlier attempt", "run"]


def norm_prompt(r):
    return re.sub(r"\s+", " ", user_text(r)).strip().lower()


def compute_phases(sessions, analyses, R, run_start, notes):
    turns = [(s, t) for s in sessions for t in analyses[s.key]["turns"]]
    cands = [(i, s, t) for i, (s, t) in enumerate(turns) if t.prompt is not None and not t.slash]
    main = None
    if run_start:
        for x in cands:
            if x[2].prompt.cite == run_start:
                main = x
        if main is None:
            notes.add("--run-start citation not found among human prompts (automatic rule used)",
                      run_start, "")
        else:
            R["phase_rule"] = "The run starts at the prompt given with --run-start (%s)." % icode(run_start)
    if main is None and cands:
        main = max(cands, key=lambda x: (x[2].tool_calls + len(x[2].side_recs), x[0]))
        R["phase_rule"] = ("The run starts at the human prompt whose turn has the most tool calls plus "
                           "sidechain records (ties: the later prompt).")
    if main is None:
        R["phase_rule"] = "No human prompt found, so every record is in the run phase."
    first_same = None
    if main is not None:
        mp = norm_prompt(main[2].prompt)
        for i, s, t in cands:
            if i < main[0] and norm_prompt(t.prompt) == mp:
                first_same = i
                break
    R["phase_rule"] += (" Before it, a prompt with the same text and the prompts after it form the "
                        "earlier attempt; everything else before the run (other prompts, slash commands, "
                        "records before a first prompt) is setup.")
    for i, (s, t) in enumerate(turns):
        if main is None or i >= main[0]:
            t.phase = "run"
        elif first_same is not None and i >= first_same and t.prompt is not None and not t.slash:
            t.phase = "earlier attempt"
        else:
            t.phase = "setup"
    phase_of = {}
    for s in sessions:
        A = analyses[s.key]
        cur = "run" if main is None else "setup"
        for r in s.recs:
            t = A["rec_turn"].get(id(r))
            if t is not None:
                cur = t.phase
            phase_of[id(r)] = cur
    R["phase_of"] = phase_of
    approx = {}
    for s in sessions:
        last = None
        for r in s.recs:
            if r.dt is not None:
                last = r
            approx[id(r)] = last
    R["approx"] = approx
    R["main"] = main
    R["run_start_rec"] = main[2].prompt if main else None
    spans = OrderedDict()
    for ph in PHASES:
        recs = [r for s in sessions for r in s.recs if phase_of.get(id(r)) == ph]
        dts = sorted([r for r in recs if r.dt], key=lambda r: r.dt)
        spans[ph] = {"recs": recs, "first": dts[0] if dts else None, "last": dts[-1] if dts else None,
                     "sessions": sorted(set(r.sid for r in recs))}
    R["spans"] = spans


def hms_approx(R, rec):
    if rec is not None and rec.dt is not None:
        return hms(rec)
    a = R.get("approx", {}).get(id(rec)) if rec is not None else None
    return ("≈" + hms(a)) if a is not None else "--:--:--"


def offset_str(R, rec):
    if rec is not None and rec.dt is None and R.get("approx", {}).get(id(rec)) is not None:
        return "≈" + offset_str(R, R["approx"][id(rec)])
    rs = R.get("run_start_rec")
    if rs is None or rs.dt is None or rec is None or rec.dt is None:
        return "not recorded"
    d = (rec.dt - rs.dt).total_seconds()
    sign = "-" if d < 0 else "+"
    d = abs(int(round(d)))
    return "%s%d:%02d:%02d" % (sign, d // 3600, (d % 3600) // 60, d % 60)


def phase_resources(sessions, analyses, R):
    P = OrderedDict((ph, Counter()) for ph in PHASES)
    T = OrderedDict((ph, zero_tokens()) for ph in PHASES)
    M = OrderedDict((ph, Counter()) for ph in PHASES)
    ph_of = R["phase_of"]
    for s in sessions:
        A = analyses[s.key]
        for k, mi in A["msgs"].items():
            ph = ph_of.get(id(mi["recs"][0]), "run")
            P[ph]["api_messages"] += 1
            add_usage(T[ph], mi["usage"])
            M[ph][mi["model"]] += 1
        for tid, c in A["calls"].items():
            P[ph_of.get(id(c["rec"]), "run")]["tool_calls"] += 1
        for d, r in A["td_all"]:
            if not r.side and isinstance(d, (int, float)) and not isinstance(d, bool):
                P[ph_of.get(id(r), "run")]["active_ms"] += d
        for r, t in A["prompts"]:
            if not t.slash:
                P[ph_of.get(id(r), "run")]["prompts"] += 1
        for r, n, a in A["slash"]:
            P[ph_of.get(id(r), "run")]["slash"] += 1
    for s, c, cmd, res, out in R["bash"]:
        P[ph_of.get(id(c["rec"]), "run")]["bash"] += 1
    for it in R["issues"]:
        P[ph_of.get(id(it["rec"]), "run")]["issues"] += 1
    for s, c, cmd, res, summ, outcome in R["tests"]:
        P[ph_of.get(id(c["rec"]), "run")]["tests"] += 1
    for s, c in R["skill_calls"]:
        P[ph_of.get(id(c["rec"]), "run")]["skill_calls"] += 1
    return P, T, M


def skill_events(sessions, analyses, R):
    """Every skill-related record with its kind, for the timeline and skills.csv."""
    ev = []
    seen_listed = set()
    for s in sessions:
        for r, names, cnt in R["available_skills"].get(s.key, []):
            new = [n for n in names if isinstance(n, str) and n not in seen_listed]
            seen_listed.update(new)
            if new:
                ev.append({"rec": r, "kind": "first listed as available", "name": "%d skills" % len(new),
                           "detail": ", ".join(new), "names": new})
        A = analyses[s.key]
        for r, n, a in A["slash"]:
            if n.startswith("/plugin") or n in ("/reload-plugins", "/skills"):
                ev.append({"rec": r, "kind": "slash command", "name": plugin_of_args(a) or "(all)",
                           "detail": (n + " " + a).strip()})
    for s, c in R["skill_calls"]:
        res = c["results"][0] if c["results"] else None
        ev.append({"rec": c["rec"], "kind": "Skill tool call", "name": to_text(g(c, "input", "skill")),
                   "detail": "is_error: %s" % (str(res["is_error"]).lower() if res else "no result")})
    for r, n, p in R["skill_inject"]:
        ev.append({"rec": r, "kind": "skill text added (invokedSkill)", "name": to_text(n),
                   "detail": "%s characters" % format(len(user_text(r)), ",")})
    for h in R["hook_named"]:
        if h["names"]:
            pl = [n for n in h["names"] if n in R["plugins"]] or h["names"][:1]
            ev.append({"rec": h["rec"], "kind": "hook output names it", "name": ", ".join(pl),
                       "detail": "%s, %s characters; names in it: %s" % (h["hook"], format(h["chars"], ","),
                                                                      ", ".join(h["names"])),
                       "names": pl})
    for h in R["hook_sent"]:
        if h["names"]:
            pl = [n for n in h["names"] if n in R["plugins"]] or h["names"][:1]
            ev.append({"rec": h["rec"], "kind": "hook text sent to the model", "name": ", ".join(pl),
                       "detail": "text of hook record %s" % h["from"].cite, "names": pl})
    for c, how, what in R["skill_reads"]:
        m = re.search(r"skills/([\w.:-]+)", what)
        ev.append({"rec": c["rec"], "kind": "skill file read", "name": m.group(1) if m else "unclassified",
                   "detail": how})
    for c, n, cmd in R["skill_cli"]:
        ev.append({"rec": c["rec"], "kind": "command-line use", "name": n,
                   "detail": one_line(to_text(g(c, "input", "description")) or cmd, 120)})
    for r, n, txt in R["skill_mentions"]:
        ev.append({"rec": r, "kind": "named in agent text", "name": n, "detail": ""})
    for s in sessions:
        for k, mi in analyses[s.key]["msgs"].items():
            sk = mi["recs"][0].obj.get("attributionSkill")
            if isinstance(sk, str) and sk:
                ev.append({"rec": mi["recs"][0], "kind": "API message attributed", "name": sk,
                           "detail": "output tokens %s" % num(g(mi["usage"], "output_tokens"))
                           if isinstance(mi["usage"], dict) else ""})
    order = {}
    for si, s in enumerate(sessions):
        for i, r in enumerate(s.recs):
            order[id(r)] = (si, i)
    ev.sort(key=lambda e: (order.get(id(e["rec"]), (0, 0)), e["kind"], e["name"]))
    return ev


def plugin_of_args(a):
    m = re.search(r"(?:install|uninstall|enable|disable)\s+([\w.-]+)", a or "")
    if m:
        return m.group(1).split("@")[0]
    m = re.search(r"marketplace\s+add\s+\S*?/([\w.-]+)", a or "")
    return m.group(1) if m else ""


def render_phases(w, sessions, analyses, R, lim):
    w("## 2. Phases and resources")
    w("")
    w("All log files are read as one run. Rule: " + R["phase_rule"])
    w("")
    P, T, M = phase_resources(sessions, analyses, R)
    w("| Phase | Start | End | Wall-clock | Active time | Sessions | Human prompts | Slash commands | "
      "API messages | Tokens in / out / cache write / cache read | Tool calls | Bash | Skill calls | "
      "Test runs | Issues |")
    w("|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|")
    for ph in PHASES:
        sp = R["spans"][ph]
        if not sp["recs"]:
            w("| %s | not found | | | | | | | | | | | | | |" % ph)
            continue
        p = P[ph]
        w("| %s | %s %s | %s %s | %s | %s | %s | %d | %d | %d | %s | %d | %d | %d | %d | %d |" % (
            ph, hms(sp["first"]), icode(sp["first"].cite) if sp["first"] else "",
            hms(sp["last"]), icode(sp["last"].cite) if sp["last"] else "",
            fmt_ms(dt_diff_ms(sp["first"].dt, sp["last"].dt)) if sp["first"] else "not found",
            fmt_ms(p["active_ms"]) if p["active_ms"] else "not recorded",
            ", ".join(icode(x[:8]) for x in sp["sessions"]), p["prompts"], p["slash"], p["api_messages"],
            " / ".join(tok_cells(T[ph])), p["tool_calls"], p["bash"], p["skill_calls"], p["tests"],
            p["issues"]))
    w("")
    w("API messages by model and phase: " + "; ".join(
        "%s: %s" % (ph, ", ".join("%s %d" % kv for kv in sorted(M[ph].items())) or "none") for ph in PHASES))
    w("")
    w("Tokens per model from the last cost-state record of each session (`modelUsage`, includes "
      "background calls such as title generation) and from `message.usage` (each `message.id` once):")
    w("")
    w("| Session | Model | Source | Messages | Input | Output | Cache write | Cache read | Cost USD |")
    w("|---|---|---|---|---|---|---|---|---|")
    for s in sessions:
        A = analyses[s.key]
        if A["cost"]:
            p, _ = cost_payload(A["cost"][-1].obj)
            mu = p.get("modelUsage")
            if isinstance(mu, dict):
                for m in sorted(mu):
                    d = mu[m] if isinstance(mu[m], dict) else {}
                    vals = []
                    for lab, ks in MU_MAP:
                        v = next((d[k] for k in ks if k in d), None)
                        vals.append(num(v) if lab != "cost" else (format(v, ".4f") if isinstance(v, (int, float))
                                                                  and not isinstance(v, bool) else "not found"))
                    w("| %s | %s | cost-state %s | | %s | %s | %s | %s | %s |" % (
                        (icode(s.short), icode(m), icode(A["cost"][-1].cite)) + tuple(vals)))
        per = OrderedDict()
        for k, mi in A["msgs"].items():
            key = (mi["model"], "sidechain" if mi["side"] else "main")
            per.setdefault(key, [zero_tokens(), 0])
            add_usage(per[key][0], mi["usage"])
            per[key][1] += 1
        for (m, ch) in sorted(per):
            tk, n = per[(m, ch)]
            w("| %s | %s | message.usage, %s | %d | %s | |" % (icode(s.short), icode(m), ch, n,
                                                             " | ".join(tok_cells(tk))))
    w("")
    w("Cost and durations exist only per session (cumulative `cost-state`), so they cannot be split "
      "between phases inside one session:")
    w("")
    w("| Session | Phases in it | Session length | Model time | Tool time | Cost | Lines +/- | Source |")
    w("|---|---|---|---|---|---|---|---|")
    for s in sessions:
        A = analyses[s.key]
        phs = [ph for ph in PHASES if any(R["phase_of"].get(id(r)) == ph for r in s.recs)]
        if A["cost"]:
            p, _ = cost_payload(A["cost"][-1].obj)
            cc = p.get("totalCostUSD")
            w("| %s | %s | %s | %s | %s | %s | %s / %s | %s |" % (
                icode(s.short), ", ".join(phs), fmt_ms(p.get("totalDuration")), fmt_ms(p.get("totalAPIDuration")),
                fmt_ms(p.get("totalToolDuration")),
                ("$" + format(cc, ".4f")) if isinstance(cc, (int, float)) and not isinstance(cc, bool) else "not found",
                num(p.get("totalLinesAdded")), num(p.get("totalLinesRemoved")), icode(A["cost"][-1].cite)))
        else:
            w("| %s | %s | not found | not found | not found | not found | not found | no cost-state record |" % (
                icode(s.short), ", ".join(phs)))
    w("")


def render_skill_usage(w, sessions, analyses, R, ev, lim):
    ph_of = R["phase_of"]
    w("## 3. Skill usage")
    w("")
    w("How skills were set up, which were available, which were used, how and when. Time offsets are "
      "from the start of the run phase (%s)." % (icode(R["run_start_rec"].cite) if R.get("run_start_rec")
                                                 else "not found"))
    w("")
    # 3.1 setup effort
    w("### 3.1 Setting up skills (human actions)")
    w("")
    sp = R["spans"]["setup"]
    hp = [(r, t) for s in sessions for r, t in analyses[s.key]["prompts"] if not t.slash and ph_of.get(id(r)) == "setup"]
    sl = [(r, n, a) for s in sessions for r, n, a in analyses[s.key]["slash"] if ph_of.get(id(r)) == "setup"]
    if sp["recs"]:
        w("- Setup phase: %s to %s, wall-clock %s, in sessions %s." % (
            icode(sp["first"].cite) if sp["first"] else "not found", icode(sp["last"].cite) if sp["last"] else "not found",
            fmt_ms(dt_diff_ms(sp["first"].dt, sp["last"].dt)) if sp["first"] else "not found",
            ", ".join(icode(x[:8]) for x in sp["sessions"])))
        w("- Human actions in setup: %d prompts and %d slash commands (%s)." % (
            len(hp), len(sl), ", ".join("%s ×%d" % kv for kv in sorted(Counter(n for r, n, a in sl).items())) or "none"))
    else:
        w("- No setup phase found.")
    for r, n, a in sl:
        if n.startswith("/plugin") or n in ("/model", "/effort", "/skills", "/reload-plugins", "/clear"):
            w("  - %s %s %s %s" % (hms(r), icode(r.cite), icode(n), icode(clean(a)) if a else ""))
    for r, t in hp:
        w("  - %s %s prompt: %s (agent activity in that turn: %d tool calls)" % (
            hms(r), icode(r.cite), icode(clean(one_line(user_text(r), 160))), t.tool_calls))
    ea = [(r, t) for s in sessions for r, t in analyses[s.key]["prompts"] if not t.slash and ph_of.get(id(r)) == "earlier attempt"]
    if ea:
        w("- Earlier attempt: %d prompts — %s" % (len(ea), ", ".join("%s %s" % (icode(r.cite), icode(clean(one_line(user_text(r), 60))))
                                                                     for r, t in ea)))
    rp = [(r, t) for s in sessions for r, t in analyses[s.key]["prompts"] if not t.slash and ph_of.get(id(r)) == "run"]
    w("- Human prompts during the run phase: %d — %s" % (len(rp), cites([r.cite for r, t in rp], lim)))
    w("")
    # 3.2 availability vs use
    w("### 3.2 Available and used")
    w("")
    listed_run = None
    for s in sessions:
        for r, names, cnt in R["available_skills"].get(s.key, []):
            if ph_of.get(id(r)) == "run" and listed_run is None:
                listed_run = (r, [n for n in names if isinstance(n, str)])
    if listed_run is None:
        last = None
        for s in sessions:
            for r, names, cnt in R["available_skills"].get(s.key, []):
                last = (r, [n for n in names if isinstance(n, str)])
        listed_run = last
    used_kinds = ("Skill tool call", "skill text added (invokedSkill)", "skill file read", "command-line use",
                  "API message attributed")
    run_used = defaultdict(Counter)
    plug_used = defaultdict(Counter)
    for e in ev:
        if ph_of.get(id(e["rec"])) != "run":
            continue
        if e["kind"] in used_kinds:
            run_used[e["name"]][e["kind"]] += 1
        elif e["kind"] in ("hook output names it", "hook text sent to the model"):
            for n in e.get("names", []):
                plug_used[n][e["kind"]] += 1
    if listed_run:
        r, names = listed_run
        by_plugin = OrderedDict()
        for n in names:
            by_plugin.setdefault(n.split(":", 1)[0] if ":" in n else "(no plugin prefix)", []).append(n)
        w("Skills listed to the agent at the run phase (%s): %d. A skill counts as used in the run if the run "
          "phase has a Skill call, an invokedSkill record, a skill file read, a command-line use or an "
          "attributed API message for it. Hook text that reaches the model is counted for the plugin whose "
          "name it contains (last column), not for the skills it mentions." % (icode(r.cite), len(names)))
        w("")
        w("| Plugin | Skills listed | Used in run | Used skills | Plugin-level use in run (hook) |")
        w("|---|---|---|---|---|")
        for pl, lst in by_plugin.items():
            used = [n for n in lst if run_used.get(n)]
            plu = plug_used.get(pl, Counter())
            w("| %s | %d | %d | %s | %s |" % (icode(pl), len(lst), len(used),
                                             ", ".join(icode(n) for n in used) or "none",
                                             ", ".join("%s %d" % kv for kv in sorted(plu.items())) or "none"))
        w("")
    else:
        w("No skill listing found.")
        w("")
    # 3.3 share of run activity
    w("### 3.3 Share of run activity under each skill")
    w("")
    w("`attributionSkill` on an assistant record names the skill whose instructions were active when the "
      "message was written. Counts are per API message (`message.id` once), run phase only; tool calls are "
      "tool_use blocks in those messages.")
    w("")
    tot_m, tot_out, tot_tools = 0, 0, 0
    per = OrderedDict()
    for s in sessions:
        A = analyses[s.key]
        for k, mi in A["msgs"].items():
            if ph_of.get(id(mi["recs"][0])) != "run":
                continue
            sk = mi["recs"][0].obj.get("attributionSkill")
            sk = sk if isinstance(sk, str) and sk else "(no skill attributed)"
            nt = sum(1 for r in mi["recs"] for b in blocks(r) if b.get("type") == "tool_use")
            out = intval(g(mi["usage"], "output_tokens")) if isinstance(mi["usage"], dict) else 0
            d = per.setdefault(sk, Counter())
            d["m"] += 1
            d["out"] += out
            d["tools"] += nt
            tot_m += 1
            tot_out += out
            tot_tools += nt
    if tot_m:
        w("| Skill | API messages | Share | Output tokens | Share | Tool calls | Share |")
        w("|---|---|---|---|---|---|---|")
        for sk in sorted(per, key=lambda k: (k.startswith("("), k)):
            d = per[sk]
            pct = lambda a, b: "%d%%" % round(100.0 * a / b) if b else "n/a"
            w("| %s | %d | %s | %s | %s | %d | %s |" % (icode(sk), d["m"], pct(d["m"], tot_m), num(d["out"]),
                                                     pct(d["out"], tot_out), d["tools"], pct(d["tools"], tot_tools)))
        w("| **Total** | %d | | %s | | %d | |" % (tot_m, num(tot_out), tot_tools))
    else:
        w("No API messages in the run phase.")
    w("")
    ctx = Counter()
    for e in ev:
        if e["kind"] in ("skill text added (invokedSkill)",) and ph_of.get(id(e["rec"])) == "run":
            ctx[e["name"]] += len(user_text(e["rec"]))
    for h in R["hook_named"]:
        if ph_of.get(id(h["rec"])) in ("run", "setup") and h["names"]:
            ctx["hook " + h["hook"] + " (" + ", ".join(h["names"][:2]) + ")"] += h["chars"]
    w("Characters of skill or hook text added to the context (text itself left out): " +
      (", ".join("%s %s" % (k, format(v, ",")) for k, v in sorted(ctx.items())) or "none found") + ".")
    w("")
    # 3.4 timeline
    w("### 3.4 Timeline")
    w("")
    w("Every skill-related record except attributed messages, agent-text mentions and command-line uses, which "
      "are summarised per task in the last three columns of 3.5. `≈` marks records without a timestamp; they "
      "take the time of the previous timestamped record.")
    w("")
    tl = [e for e in ev if e["kind"] not in ("API message attributed", "named in agent text", "command-line use")]
    if tl:
        w("| Time | From run start | Phase | Task | Kind | Skill or plugin | Detail | Citation |")
        w("|---|---|---|---|---|---|---|---|")
        for e in tl:
            w("| %s | %s | %s | %s | %s | %s | %s | %s |" % (
                hms_approx(R, e["rec"]), offset_str(R, e["rec"]), ph_of.get(id(e["rec"]), "run"),
                R["rec_task"].get(id(e["rec"]), "none"), e["kind"], icode(clean(e["name"])),
                cell(clean(e["detail"]), 600), icode(e["rec"].cite)))
    else:
        w("Not found.")
    w("")
    # 3.5 per task
    w("### 3.5 Skills per task")
    w("")
    if R["tasks"]:
        w("| Task | Phase | Start | Skill calls | Skill text added | Hook injections | Attributed messages (by skill) | Command-line uses | Named in agent text |")
        w("|---|---|---|---|---|---|---|---|---|")
        for t in R["tasks"]:
            k = Counter()
            att = Counter()
            cli = Counter()
            men = Counter()
            for e in ev:
                if R["rec_task"].get(id(e["rec"])) != t["id"]:
                    continue
                if e["kind"] == "API message attributed":
                    att[e["name"]] += 1
                elif e["kind"] == "command-line use":
                    cli[e["name"]] += 1
                elif e["kind"] == "named in agent text":
                    men[e["name"]] += 1
                else:
                    k[e["kind"]] += 1
            fmt = lambda c: ", ".join("%s %d" % kv for kv in sorted(c.items())) or "0"
            w("| %s | %s | %s | %d | %d | %d | %s | %s | %s |" % (
                t["id"], ph_of.get(id(t["start"]), "run") if t["start"] else "", offset_str(R, t["start"]),
                k["Skill tool call"], k["skill text added (invokedSkill)"], k["hook output names it"],
                fmt(att), fmt(cli), fmt(men)))
    else:
        w("No tasks.")
    w("")


def render(sessions, analyses, R, inputs, file_stats, notes, args):
    L = []
    w = L.append
    lim = args.max_cites
    name = args.name or "this run"
    w("# Agent log — %s" % name if args.name else "# Agent log")
    w("")
    w("Generated by `%s` from Claude Code session logs with fixed rules. It describes what the "
      "logs record and does not evaluate it. Citations are `<session>:L<line>` (session id prefix, "
      "line in that session's log file; `@<file>` when the line is in another file). Passwords, keys, "
      "tokens, email addresses and account IDs are redacted; system prompts, hook-injected text, "
      "skill text and `<system-reminder>` blocks are left out. \"Not found\" means the logs contain "
      "no record of that item." % GENERATOR)
    w("")
    w("Contents: 1 Run summary · 2 Phases and resources · 3 Skill usage · 4 Tasks · 5 Setup · 6 Issues · "
      "7 Test runs · 8 Technologies · 9 Subagents and browser automation · 10 Human prompts · 11 Turn log · "
      "12 Data quality")
    w("")

    # gather run facts
    all_recs = [r for s in sessions for r in s.recs]
    dts = [r for r in all_recs if r.dt]
    first = min(dts, key=lambda r: r.dt) if dts else None
    last = max(dts, key=lambda r: r.dt) if dts else None
    active = []
    for s in sessions:
        for d, r in analyses[s.key]["td_all"]:
            if not r.side and isinstance(d, (int, float)) and not isinstance(d, bool):
                active.append((d, r.cite))
    costs = []
    for s in sessions:
        A = analyses[s.key]
        if A["cost"]:
            p, _ = cost_payload(A["cost"][-1].obj)
            costs.append((p, A["cost"][-1].cite))
    def csum(k):
        v = [p.get(k) for p, c in costs if isinstance(p.get(k), (int, float)) and not isinstance(p.get(k), bool)]
        return sum(v) if v else None
    tok_main, tok_side = zero_tokens(), zero_tokens()
    model_msgs = Counter()
    for s in sessions:
        for k, mi in analyses[s.key]["msgs"].items():
            add_usage(tok_side if mi["side"] else tok_main, mi["usage"])
            model_msgs[mi["model"]] += 1
    prompts = [(r, t) for s in sessions for r, t in analyses[s.key]["prompts"] if not t.slash]
    slashes = [(r, n, a) for s in sessions for r, n, a in analyses[s.key]["slash"]]
    bash_err = [b for b in R["bash"] if b[3] and b[3]["is_error"]]
    bash_sig = [b for b in R["bash"] if b[3] and not b[3]["is_error"] and b[3].get("signals")]
    tests = R["tests"]
    tcount = Counter(t[5] for t in tests)
    sub_types = Counter(to_text(g(c, "input", "subagent_type")) or "(not set)" for s, c in R["subagents"])
    sub_models = Counter(to_text(g(c, "input", "model")) or "not set" for s, c in R["subagents"])
    reviews = [(s, c) for s, c in R["subagents"]
               if REVIEW_RE.search(to_text(g(c, "input", "subagent_type")) + " " +
                                   to_text(g(c, "input", "description")))]
    skill_calls = Counter(to_text(g(c, "input", "skill")) for s, c in R["skill_calls"])

    # 1 ------------------------------------------------------------------
    w("## 1. Run summary")
    w("")
    w("One column so that summaries of several runs can be placed side by side.")
    w("")
    w("| Aspect | %s | Source |" % cell(name, 40))
    w("|---|---|---|")
    rows = []
    rows.append(("Date (first timestamp)", first.ts[:10] if first else "not found",
                 icode(first.cite) if first else ""))
    rows.append(("Log files / sessions", "%d / %d" % (len(inputs), len(sessions)),
                 ", ".join(icode(s.short) for s in sessions) or "none"))
    rows.append(("Records processed", num(len(all_recs)), "section 12"))
    rows.append(("Wall-clock span", ("%s→%s, %s" % (hms(first), hms(last),
                                                     fmt_ms(dt_diff_ms(first.dt, last.dt))))
                 if first else "not found",
                 ("%s to %s" % (icode(first.cite), icode(last.cite))) if first else ""))
    rows.append(("Active time (sum of turn_duration)",
                 fmt_ms(sum(d for d, c in active)) if active else "not recorded",
                 cites([c for d, c in active], 6)))
    rows.append(("Session length / model time / tool time (cost-state)",
                 " / ".join(fmt_ms(csum(k)) if csum(k) is not None else "not found"
                            for k in ("totalDuration", "totalAPIDuration", "totalToolDuration")),
                 cites([c for p, c in costs], 6)))
    rows.append(("Cost (cost-state)", ("$" + format(csum("totalCostUSD"), ".4f"))
                 if csum("totalCostUSD") is not None else "not found", cites([c for p, c in costs], 6)))
    rows.append(("Lines added / removed (cost-state)",
                 "%s / %s" % (num(csum("totalLinesAdded")), num(csum("totalLinesRemoved"))),
                 cites([c for p, c in costs], 6)))
    for ph in PHASES:
        sp = R["spans"][ph]
        rows.append(("Phase: " + ph, ("%s→%s, %s" % (hms(sp["first"]), hms(sp["last"]),
                                                    fmt_ms(dt_diff_ms(sp["first"].dt, sp["last"].dt))))
                     if sp["first"] else "not found",
                     ("%s to %s" % (icode(sp["first"].cite), icode(sp["last"].cite))) if sp["first"] else "section 2"))
    rows.append(("Run phase starts at", icode(R["run_start_rec"].cite) if R.get("run_start_rec") else "not found",
                 "section 2"))
    rows.append(("Tasks", "%d (%s)" % (len(R["tasks"]), "subagent calls" if R["subagents"] and
                                        R["tasks"] and R["tasks"][0]["id"].startswith("S")
                                        else "human prompts"), "section 4"))
    rows.append(("Human prompts (not slash commands)", str(len(prompts)),
                 cites([r.cite for r, t in prompts], 8)))
    rows.append(("Slash commands", str(len(slashes)), "section 10.2"))
    rows.append(("Subagent runs (Task/Agent calls), by type",
                 "%d%s" % (len(R["subagents"]), (": " + ", ".join("%s %d" % kv for kv in sorted(sub_types.items())))
                           if sub_types else ""), "section 9.1"))
    rows.append(("Subagent calls naming \"review\" in type or description", str(len(reviews)),
                 cites([c["rec"].cite for s, c in reviews], 6)))
    rows.append(("Parallel subagent batches (≥2 Task/Agent calls in one message)",
                 str(len(R["batches"])) + ((" (sizes: %s)" % ", ".join(str(len(b)) for s, b in R["batches"]))
                                           if R["batches"] else ""),
                 cites([b[0]["rec"].cite for s, b in R["batches"]], 6)))
    rows.append(("Model in subagent calls (input.model)",
                 ", ".join("%s %d" % kv for kv in sorted(sub_models.items())) or "not found", "section 9.1"))
    rows.append(("API messages by model", ", ".join("%s %d" % (m, n) for m, n in sorted(model_msgs.items()))
                 or "not found", "section 2"))
    rows.append(("Tokens main chain (in / out / cache write / cache read)", " / ".join(tok_cells(tok_main)),
                 "section 2"))
    rows.append(("Tokens sidechain (in / out / cache write / cache read)", " / ".join(tok_cells(tok_side)),
                 "section 2"))
    rows.append(("Tool calls", str(sum(len(analyses[s.key]["calls"]) for s in sessions)), "section 5"))
    rows.append(("Commands run (Bash calls)", str(len(R["bash"])), "section 11"))
    rows.append(("Bash results with is_error: true", str(len(bash_err)),
                 cites([b[3]["rec"].cite for b in bash_err], 8)))
    rows.append(("Bash results not marked is_error but with failure signals", str(len(bash_sig)),
                 cites([b[3]["rec"].cite for b in bash_sig], 8)))
    rows.append(("Test runs (pass / failures / no outcome / no result)",
                 "%d (%d / %d / %d / %d)" % (len(tests), tcount["pass"], tcount["failures"],
                                            tcount["no outcome found"], tcount["no result found"]),
                 "section 7"))
    rows.append(("Issues registered", str(len(R["issues"])), "section 6"))
    rows.append(("Files written (distinct paths)", str(len(set(p for c, p, h in R["writes"]))), "section 8.3"))
    rows.append(("Skill tool calls", str(sum(skill_calls.values())) +
                 ((" (" + ", ".join("%s %d" % kv for kv in sorted(skill_calls.items())) + ")") if skill_calls else ""),
                 "section 3.6"))
    hooknames = Counter(n for h in R["hook_named"] for n in h["names"])
    rows.append(("Hook outputs naming a skill or plugin",
                 ", ".join("%s %d" % kv for kv in sorted(hooknames.items())) or "none found", "sections 3.7, 5"))
    run_used = sorted(set(e["name"] for e in R["events"] if R["phase_of"].get(id(e["rec"])) == "run" and
                          e["kind"] in ("Skill tool call", "skill text added (invokedSkill)",
                                        "skill file read", "command-line use", "API message attributed")))
    hook_pl = sorted(set(n for e in R["events"] if R["phase_of"].get(id(e["rec"])) == "run" and
                         e["kind"] == "hook text sent to the model" for n in e.get("names", [])))
    rows.append(("Skills used in the run phase (Skill call, skill text, file read, CLI or attribution)",
                 "%d: %s" % (len(run_used), ", ".join(run_used)) if run_used else "0", "section 3.2"))
    rows.append(("Plugins whose hook text was sent to the model in the run phase",
                 "%d: %s" % (len(hook_pl), ", ".join(hook_pl)) if hook_pl else "0", "section 3.2"))
    am = [mi for s in sessions for k, mi in analyses[s.key]["msgs"].items() if R["phase_of"].get(id(mi["recs"][0])) == "run"]
    att = [mi for mi in am if isinstance(mi["recs"][0].obj.get("attributionSkill"), str) and mi["recs"][0].obj.get("attributionSkill")]
    rows.append(("Run-phase API messages with a skill attributed", "%d of %d" % (len(att), len(am)), "section 3.3"))
    rows.append(("Skills available (last listing)", str(len(skill_names_last(R))) if R["available_skills"]
                 else "not found", "section 3.2"))
    rows.append(("Browser automation (Bash commands / MCP browser calls)",
                 "%d / %d" % (len([b for b in R["browser"] if b[1] == "Bash"]),
                              len([b for b in R["browser"] if b[1] != "Bash"])), "section 9"))
    for a, v, src in rows:
        w("| %s | %s | %s |" % (a, cell(v, 300), src or " "))
    w("")

    # 2 ------------------------------------------------------------------
    render_phases(w, sessions, analyses, R, lim)
    # 3 ------------------------------------------------------------------
    render_skill_usage(w, sessions, analyses, R, R["events"], lim)
    # 8 ------------------------------------------------------------------
    w("### 3.6 Skill tool calls")
    w("")
    if R["skill_calls"]:
        w("| Citation | Time | Task | Chain | Skill | Args | Result | Agent's text before the call |")
        w("|---|---|---|---|---|---|---|---|")
        for s, c in R["skill_calls"]:
            A = analyses[s.key]
            inp = c["input"] if isinstance(c["input"], dict) else {}
            res = c["results"][0] if c["results"] else None
            pv = A["prev_text"].get(id(c["rec"]))
            w("| %s | %s | %s | %s | %s | %s | %s | %s |" % (
                icode(c["rec"].cite), hms(c["rec"]), R["rec_task"].get(id(c["rec"]), "none"),
                "sidechain" if c["rec"].side else "main",
                icode(clean(to_text(inp.get("skill") or inp.get("command")))),
                cell(clean(to_text(inp.get("args"))), 80) if inp.get("args") else "none",
                ("is_error: %s (%s)" % (str(res["is_error"]).lower(), icode(res["rec"].cite))) if res else "no result found",
                ("%s (%s)" % (cell(clean(pv[0]), 160), icode(pv[1]))) if pv else "not found"))
    else:
        w("Not found.")
    w("")
    w("### 3.7 Per-skill overview")
    w("")
    w("Columns: Skill tool calls; records that carried the skill's text into the conversation "
      "(`invokedSkill`, text left out); API messages attributed to the skill (`attributionSkill`); "
      "Bash commands in which a simple command starts with the skill's name; agent text that names "
      "the skill (matched: %s)." % R["mention_rule"])
    w("")
    hook_by = defaultdict(list)
    for h in R["hook_named"]:
        for n in h["names"]:
            hook_by[n].append(h["rec"].cite)
    sent_by = defaultdict(list)
    for h in R["hook_sent"]:
        for n in h["names"]:
            sent_by[n].append(h["rec"].cite)
    names = set(skill_calls) | set(n for r, n, p in R["skill_inject"] if isinstance(n, str)) | \
        set(R["skill_attr"]) | set(n for c, n, cmd in R["skill_cli"]) | set(n for r, n, t in R["skill_mentions"]) | \
        set(hook_by) | set(sent_by)
    if names:
        w("Some plugins (for example ones that set a \"mode\") act through a hook that adds text at session "
          "start instead of the Skill tool. Their use shows in the two hook columns: hook records whose output "
          "names the skill or plugin, and API request content (`api-request-blob`) that contains that hook "
          "output, i.e. text that was sent to the model. Plugin names: %s." % (
              ", ".join(icode(p_) for p_ in R["plugins"]) or "none found"))
        w("")
        w("| Skill or plugin | Listed as available | Tool calls | Injected | Messages attributed (tokens out) | CLI commands | Hook output naming it | Hook output sent to the model | Mentions in agent text | Mentioned without a Skill call in that session |")
        w("|---|---|---|---|---|---|---|---|---|---|")
        listed = skill_names_all(R)
        for n in sorted(names):
            inj = [r for r, nm, p in R["skill_inject"] if nm == n]
            at = R["skill_attr"].get(n)
            cli = [c for c, nm, cmd in R["skill_cli"] if nm == n]
            men = [(r, t) for r, nm, t in R["skill_mentions"] if nm == n]
            called_in = set(s.key for s, c in R["skill_calls"] if to_text(g(c, "input", "skill")) == n)
            men_nocall = [r for r, t in men if not any(r in s.recs for s in sessions if s.key in called_in)]
            hb, sb = hook_by.get(n, []), sent_by.get(n, [])
            w("| %s | %s | %d | %d %s | %s | %d %s | %d %s | %d %s | %d %s | %s |" % (
                icode(n) + (" (plugin)" if n in R["plugins"] else ""),
                "yes" if n in listed else ("plugin" if n in R["plugins"] else "not found in listing"),
                skill_calls.get(n, 0),
                len(inj), cites([r.cite for r in inj], 3) if inj else "",
                ("%d (%s) from %s to %s" % (at["msgs"], num(at["tok"]["output"]), icode(at["first"]), icode(at["last"])))
                if at else "0",
                len(cli), cites([c["rec"].cite for c in cli], 3) if cli else "",
                len(hb), cites(hb, 3) if hb else "", len(sb), cites(sb, 3) if sb else "",
                len(men), cites([r.cite for r, t in men], 3) if men else "",
                cites([r.cite for r in men_nocall], 3) if men_nocall else "none"))
    else:
        w("Not found.")
    w("")
    w("### 3.8 Skill file reads")
    w("")
    w("Skill file reads (Read of a path with `SKILL.md` or `/skills/`, or Bash naming them or `.claude/plugins`):")
    w("")
    if R["skill_reads"]:
        for c, how, what in R["skill_reads"]:
            w("- %s %s %s" % (icode(c["rec"].cite), how, icode(clean(one_line(what, 200)))))
    else:
        w("- not found")
    w("")
    # 4 ------------------------------------------------------------------
    w("## 4. Tasks")
    w("")
    w("Rule used: " + R["task_rule"] + " Task ids found in descriptions (pattern `T-001`, `PRE-001`, "
      "`B-1`) are shown in the Ids column.")
    w("")
    if not R["tasks"]:
        w("Not found.")
    else:
        w("| Task | Phase | Ids | Session | Start | End | Active time | Type | Model | Description or prompt | "
          "Tool calls | Bash | Bash is_error | Test runs (pass/fail) | Issues | Files written | Skill calls | "
          "Tokens in / out / cache write / cache read |")
        w("|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|")
        for t in R["tasks"]:
            m, tk = task_metrics(t, R, analyses)
            w("| %s | %s | %s | %s | %s %s | %s %s | %s | %s | %s | %s | %d | %d | %d | %d (%d/%d) | %d | %d | %d | %s |" % (
                t["id"], R["phase_of"].get(id(t["start"]), "") if t["start"] else "", ", ".join(t["ids"]) or " ",
                icode(t["s"].short),
                hms(t["start"]), icode(t["start"].cite) if t["start"] else "",
                hms(t["end"]), icode(t["end"].cite) if t["end"] else "not found",
                fmt_ms(t["active"]) if t["active"] is not None else "not recorded",
                cell(t["type"], 40), cell(t["model"], 40), cell(clean(t["label"]), 120),
                m["tool_calls"], m["bash"], m["bash_err"], m["tests"], m["tests_pass"],
                m["tests_failures"], m["issues"], m["writes"], m["skills"], " / ".join(tok_cells(tk))))
    w("")

    # 5 ------------------------------------------------------------------
    w("## 5. Setup and changes")
    w("")
    prev = {}
    for s in sessions:
        A = analyses[s.key]
        w("### Session %s" % s.short)
        w("")
        w("| Field | First value | Changes |")
        w("|---|---|---|")
        for f, vals in A["setup"].items():
            if not vals:
                w("| %s | not found | |" % f)
                continue
            v0, c0 = vals[0]
            ch = "; ".join("→ %s (%s)" % (icode(clean(v)), icode(c)) for v, c in vals[1:lim or None])
            if lim and len(vals) - 1 > lim:
                ch += " (+%d more)" % (len(vals) - 1 - lim)
            w("| %s | %s (%s) | %s |" % (f, icode(clean(v0)), icode(c0), ch or "none"))
        w("")
        facts = []
        for r, ses in [x for x in R["derived"] if x[0] in s.recs]:
            if isinstance(ses, list):
                for d in ses:
                    if isinstance(d, dict):
                        facts.append("Continues session %s via %s (%s)" % (
                            icode(to_text(d.get("id"))[:8]), icode(to_text(d.get("via"))), icode(r.cite)))
        tl = [x for x in R["tools_avail"] if x[0] in s.recs]
        if tl:
            seen = None
            for r, tools in tl:
                v = ", ".join(sorted(to_text(x) for x in tools)) if isinstance(tools, list) else to_text(tools)
                if v != seen:
                    facts.append("Tools used so far (tools-used record): %s (%s)" % (v, icode(r.cite)))
                    seen = v
        for r, names, cnt in R["available_skills"].get(s.key, []):
            key = tuple(sorted(to_text(x) for x in names))
            if key == prev.get("skills"):
                facts.append("Skills listed to the agent: %s, same names as the previous listing (%s)" % (
                    to_text(cnt), icode(r.cite)))
            else:
                old = set(prev.get("skills") or ())
                newn = [x for x in names if to_text(x) not in old] if old else names
                facts.append("Skills listed to the agent: %s (%s)%s: %s" % (
                    to_text(cnt), icode(r.cite), "; new since the previous listing" if old else "",
                    ", ".join(icode(x) for x in newn) or "none"))
                gone = sorted(old - set(key))
                if gone:
                    facts.append("Skills no longer listed: " + ", ".join(icode(x) for x in gone))
            prev["skills"] = key
        for lab, lst in (("Subagent types listed", R["agent_types"]),
                         ("MCP servers with instructions", R["mcp"])):
            for r, added, removed in [x for x in lst if x[0] in s.recs]:
                v = ", ".join(icode(to_text(x)) for x in (added or [])) or "none"
                rm_ = ("; removed " + ", ".join(icode(to_text(x)) for x in removed)) if removed else ""
                if prev.get(lab) == v + rm_:
                    facts.append("%s: same as the previous session (%s)" % (lab, icode(r.cite)))
                else:
                    facts.append("%s: %s%s (%s)" % (lab, v, rm_, icode(r.cite)))
                prev[lab] = v + rm_
        for r, path, typ in [x for x in R["instr_files"] if x[0] in s.recs]:
            facts.append("Instruction file loaded: %s (type %s) (%s)" % (
                icode(clean(to_text(path))), to_text(typ), icode(r.cite)))
        for h in [x for x in R["hook_named"] if x["rec"] in s.recs]:
            if h["kind"] == "hook_success":
                facts.append("Hook ran: %s, event %s, command field %s, exit code %s, %s; output %s characters, "
                             "first line %s; skill or plugin names in output: %s (%s)" % (
                                 icode(h["hook"]), h["event"], icode(clean(one_line(h["command"], 80))) if h["command"]
                                 else "empty", to_text(h["exit"]), fmt_ms(h["ms"]) if h["ms"] is not None
                                 else "duration not recorded", format(h["chars"], ","),
                                 icode(clean(one_line(h["first"], 80))) if h["first"] else "(empty)",
                                 ", ".join(icode(n) for n in h["names"]) or "none", icode(h["rec"].cite)))
            else:
                facts.append("Hook added context: %s, event %s, %s characters (text left out); skill or plugin "
                             "names in it: %s (%s)" % (icode(h["hook"]), h["event"], format(h["chars"], ","),
                                                       ", ".join(icode(n) for n in h["names"]) or "none",
                                                       icode(h["rec"].cite)))
        for h in [x for x in R["hook_sent"] if x["rec"] in s.recs]:
            facts.append("Text from hook record %s (%s) found in text sent to the model, first at %s "
                         "(api-request-blob); names in it: %s" % (
                             icode(h["from"].cite), icode(h["hook"]), icode(h["rec"].cite),
                             ", ".join(icode(n) for n in h["names"]) or "none"))
        sc = [(r, n, a) for r, n, a in A["slash"] if n in SETUP_SLASH_COMMANDS or n.startswith("/plugin")
              or n in ("/effort", "/skills", "/reload-plugins")]
        for r, n, a in sc:
            facts.append("Setup slash command %s %s (%s)" % (icode(n), icode(clean(a)) if a else "",
                                                            icode(r.cite)))
        for r in A["compactions"]:
            facts.append("Context compaction (%s)" % icode(r.cite))
        tc = Counter()
        firsts = {}
        for tid, c in A["calls"].items():
            tc[c["name"]] += 1
            firsts.setdefault(c["name"], c["rec"].cite)
        facts.append("Tools called: " + (", ".join("`%s` ×%d (first %s)" % (n, tc[n], icode(firsts[n]))
                                                   for n in sorted(tc)) or "none"))
        for f in facts:
            w("- " + f)
        w("")
    if R["perm"]:
        w("Permission decisions on tool results (`permissionDecision`, all sessions): " + ", ".join(
            "%s/%s ×%d" % (d, rt, n) for (d, rt), n in sorted(R["perm"].items())))
        w("")

    # 6 ------------------------------------------------------------------
    w("## 6. Issues")
    w("")
    w("An issue is a tool result marked `is_error: true`, a tool result with failure signals (fixed "
      "patterns, section 12), an API error record or an interruption. The category comes from the "
      "first matching rule below; the rule is shown with each issue. No resolution status is judged.")
    w("")
    w("| Order | Category | Rule |")
    w("|---|---|---|")
    for i, (cat, label, orx, crx) in enumerate(ISSUE_RULES, 1):
        w("| %d | %s | %s%s |" % (i, cat, label, " (command must match too)" if crx else ""))
    w("| %d | unclassified | no rule matched (an is_error result then counts as tool-error) |" % (len(ISSUE_RULES) + 1))
    w("")
    w("### 6.1 Issues by category")
    w("")
    if R["issues"]:
        cats = OrderedDict()
        for it in R["issues"]:
            cats.setdefault(it["cat"], []).append(it)
        w("| Category | Count | Share | Rules matched | Issues |")
        w("|---|---|---|---|---|")
        for cat in sorted(cats, key=lambda c: (-len(cats[c]), c)):
            its = cats[cat]
            rules = Counter(x["rule"] for x in its)
            w("| %s | %d | %d%% | %s | %s |" % (cat, len(its), round(100.0 * len(its) / len(R["issues"])),
                                              "; ".join("%s ×%d" % kv for kv in sorted(rules.items())),
                                              ", ".join(x["id"] for x in its)))
        w("| **Total** | **%d** | | | |" % len(R["issues"]))
        kinds = Counter(x["kind"] for x in R["issues"])
        w("")
        w("By kind: " + ", ".join("%s %d" % kv for kv in sorted(kinds.items())))
    else:
        w("Not found.")
    w("")
    w("### 6.2 Issue register")
    w("")
    if R["issues"]:
        w("| Id | Citation | Time | Task | Category | Kind | Tool and call | Command (description or start) | "
          "Matching or first output line | Agent's next text |")
        w("|---|---|---|---|---|---|---|---|---|---|")
        for it in R["issues"]:
            A = analyses[it["s"].key]
            c = it["call"]
            nx = A["next_text"].get(id(it["rec"]))
            desc = to_text(g(c, "input", "description")) if c else ""
            w("| %s | %s | %s | %s | %s | %s | %s | %s | %s | %s |" % (
                it["id"], icode(it["rec"].cite), hms(it["rec"]), R["rec_task"].get(id(it["rec"]), "none"),
                it["cat"], it["kind"],
                ("`%s` %s" % (c["name"], icode(c["rec"].cite))) if c else "none",
                cell(clean(desc or it["cmd"]), 100) if (desc or it["cmd"]) else " ",
                cell(clean(it["line"]), 160),
                ("%s (%s)" % (cell(clean(nx[0]), 200), icode(nx[1]))) if nx else "not found"))
    else:
        w("Not found.")
    w("")

    # 7 ------------------------------------------------------------------
    w("## 7. Test runs")
    w("")
    w("A test run is a Bash call whose command matches the test-runner pattern (jest, vitest, pytest, "
      "mocha, playwright test, node --test, npm/pnpm/yarn test, go test, cargo test). Counts are read "
      "from summary lines in the output; output cut by `| tail` or `| grep` may hide them.")
    w("")
    if tests:
        w("| # | Citation | Time | Task | Description or command | Outcome | Summaries (runner: passed/failed) | Result |")
        w("|---|---|---|---|---|---|---|---|")
        for i, (s, c, cmd, res, summ, outcome) in enumerate(tests, 1):
            desc = to_text(g(c, "input", "description"))
            w("| %d | %s | %s | %s | %s | %s | %s | %s |" % (
                i, icode(c["rec"].cite), hms(c["rec"]), R["rec_task"].get(id(c["rec"]), "none"),
                cell(clean(desc or cmd), 100), outcome,
                "; ".join("%s: %d/%d" % x for x in summ) or "none found",
                icode(res["rec"].cite) if res else "no result found"))
    else:
        w("Not found.")
    w("")

    # 8 ------------------------------------------------------------------
    w("## 8. Technologies")
    w("")
    w("Taken only from text in the logs: package.json objects in commands, outputs or Write content; "
      "install and scaffold commands; `node -v` output; paths of written files.")
    w("")
    w("### 8.1 Runtime and scaffolding")
    w("")
    nv = OrderedDict()
    for r, v in R["node_versions"]:
        nv.setdefault(v, r.cite)
    w("- Node.js versions printed by `node -v`: " + (", ".join("%s (%s)" % (v, icode(c)) for v, c in nv.items())
                                                    or "not found"))
    sc = OrderedDict()
    for c, m in R["scaffold"]:
        sc.setdefault(m, c["rec"].cite)
    w("- Scaffold commands: " + (", ".join("%s (%s)" % (icode(m), icode(c)) for m, c in sc.items()) or "not found"))
    w("")
    w("### 8.2 Packages")
    w("")
    pk = OrderedDict()
    for c, obj, how in R["pkgjson"]:
        pname = to_text(obj.get("name")) or "(no name)"
        for sect in ("dependencies", "devDependencies"):
            deps = obj.get(sect)
            if isinstance(deps, dict):
                for dn in sorted(deps):
                    key = (pname, dn)
                    e = pk.setdefault(key, {"sect": set(), "ver": [], "first": c["rec"].cite})
                    e["sect"].add(sect)
                    v = to_text(deps[dn])
                    if v not in e["ver"]:
                        e["ver"].append(v)
    if pk:
        w("| package.json name | Package | Section | Version specs seen (in order) | First seen |")
        w("|---|---|---|---|---|")
        for (pname, dn), e in pk.items():
            w("| %s | %s | %s | %s | %s |" % (cell(pname, 40), icode(dn), ", ".join(sorted(e["sect"])),
                                              cell(" → ".join(e["ver"]), 100), icode(e["first"])))
    else:
        w("No package.json content found.")
    w("")
    inst = OrderedDict()
    for c, cmd, pkgs in R["installs"]:
        for p in pkgs:
            inst.setdefault(p, c["rec"].cite)
    w("Packages named in install commands: " + (", ".join("%s (%s)" % (icode(p), icode(c)) for p, c in inst.items())
                                                or "none (install commands without package names only)"
                                                if R["installs"] else "not found"))
    w("")
    w("Install commands: %d — %s" % (len(R["installs"]), cites([c["rec"].cite for c, cmd, p in R["installs"]], lim)))
    w("")
    w("### 8.3 Files written")
    w("")
    fw = OrderedDict()
    for c, path, how in R["writes"]:
        e = fw.setdefault(path, {"how": Counter(), "first": c["rec"].cite, "n": 0})
        e["how"][how] += 1
        e["n"] += 1
    if fw:
        ext = Counter()
        for p in fw:
            b = p.rsplit("/", 1)[-1]
            ext[b.rsplit(".", 1)[-1].lower() if "." in b[1:] else "(none)"] += 1
        w("Distinct paths by extension: " + ", ".join("%s %d" % kv for kv in sorted(ext.items(), key=lambda kv: (-kv[1], kv[0]))))
        w("")
        hw = Counter()
        for p, e in fw.items():
            hw.update(e["how"])
        w("Write operations by method: " + ", ".join("%s %d" % kv for kv in sorted(hw.items())))
        w("")
        w("| Path (resolved: last `cd` in the command, else the record cwd) | Writes | Method | First |")
        w("|---|---|---|---|")
        for p, e in fw.items():
            w("| %s | %d | %s | %s |" % (icode(clean(p)), e["n"], ", ".join(sorted(e["how"])), icode(e["first"])))
    else:
        w("Not found.")
    w("")

    # 9 ------------------------------------------------------------------
    w("## 9. Subagents and browser automation")
    w("")
    w("Browser automation: %d Bash commands naming a browser tool, %d MCP browser calls — %s" % (
        len([b for b in R["browser"] if b[1] == "Bash"]), len([b for b in R["browser"] if b[1] != "Bash"]),
        cites([c["rec"].cite for c, k in R["browser"]], lim)))
    w("")
    w("### 9.1 Subagents")
    w("")
    if R["subagents"]:
        w("| Citation | Time | Task | Type | Model | Description (agent's words) | Result | Duration (toolUseResult) | Tokens (toolUseResult) |")
        w("|---|---|---|---|---|---|---|---|---|")
        for s, c in R["subagents"]:
            inp = c["input"] if isinstance(c["input"], dict) else {}
            res = c["results"][0] if c["results"] else None
            tur = res["rec"].obj.get("toolUseResult") if res else None
            tur = tur if isinstance(tur, dict) else {}
            w("| %s | %s | %s | %s | %s | %s | %s | %s | %s |" % (
                icode(c["rec"].cite), hms(c["rec"]), R["call_task"].get(id(c), "none"),
                cell(to_text(inp.get("subagent_type")) or "not set", 40),
                cell(to_text(inp.get("model")) or "not set", 30), cell(clean(to_text(inp.get("description"))), 120),
                ("is_error: %s (%s)" % (str(res["is_error"]).lower(), icode(res["rec"].cite))) if res else "no result found",
                fmt_ms(tur.get("totalDurationMs")) if "totalDurationMs" in tur else "not recorded",
                num(tur.get("totalTokens")) if "totalTokens" in tur else "not recorded"))
        w("")
        if R["batches"]:
            w("Parallel batches: " + "; ".join("%d calls in one message (%s)" % (len(b), icode(b[0]["rec"].cite))
                                               for s, b in R["batches"]))
            w("")
    else:
        w("No Task/Agent calls found.")
        w("")
    side_found = False
    for s in sessions:
        A = analyses[s.key]
        for gk, rl in A["groups"].items():
            side_found = True
            nm = sum(1 for k, mi in A["msgs"].items() if mi["side"] and mi["recs"][0].group == gk)
            w("- Sidechain %s in %s: %d records, %s to %s, %d API messages" % (
                icode(gk), icode(s.short), len(rl), icode(rl[0].cite), icode(rl[-1].cite), nm))
    if not side_found:
        w("Sidechain records: not found.")
    w("")

    # 10 ------------------------------------------------------------------
    w("## 10. Human prompts")
    w("")
    w("### 10.1 Prompts")
    w("")
    if prompts:
        w("| # | Citation | Time | Task | Origin | Prompt source | Text |")
        w("|---|---|---|---|---|---|---|")
        for i, (r, t) in enumerate(prompts, 1):
            w("| %d | %s | %s | %s | %s | %s | %s |" % (
                i, icode(r.cite), r.ts or "not found", R["rec_task"].get(id(r), "none"), cell(t.origin, 60),
                cell(to_text(r.obj.get("promptSource")), 20) or "not recorded",
                cell(clean(user_text(r)), 400)))
    else:
        w("Not found.")
    w("")
    w("### 10.2 Slash commands")
    w("")
    if slashes:
        w("| Citation | Time | Command | Args | Record |")
        w("|---|---|---|---|---|")
        for r, n, a in slashes:
            w("| %s | %s | %s | %s | %s |" % (icode(r.cite), r.ts or "not found", icode(clean(n)),
                                             cell(clean(a)) if a else "none", r.type))
    else:
        w("Not found.")
    w("")

    # 11 -----------------------------------------------------------------
    w("## 11. Turn log")
    w("")
    w("One line per event. A tool call line also shows its result (→). Thinking blocks and records "
      "whose text is left out are counted per turn. Agent text is cut at %d characters%s." % (
          args.text_chars, "; the full log is in AGENT_LOG_DETAIL.md" if args.detail else
          "; run with --detail for the full log"))
    w("")
    for s in sessions:
        A = analyses[s.key]
        w("### Session %s" % s.short)
        w("")
        if not A["turns"]:
            w("No turns found.")
            w("")
        for t in A["turns"]:
            render_turn_short(w, s, A, R, t, args)
    # 12 -----------------------------------------------------------------
    w("## 12. Data quality")
    w("")
    tcount = defaultdict(Counter)
    firstc = {}
    for s in sessions:
        for r in s.recs:
            k = r.type or "(no type)"
            tcount[k][r.fname] += 1
            firstc.setdefault(k, r.cite)
    if tcount:
        w("| Record type | Status | Count | First |")
        w("|---|---|---|---|")
        for k in sorted(tcount):
            st = "analyzed" if k in ANALYZED_TYPES else ("metadata read" if k in ("attachment", "tools-used",
                                                                              "derived-from", "permission-mode",
                                                                              "api-request-blob")
                                                         else ("counted only" if k in COUNTED_TYPES else "unknown"))
            w("| %s | %s | %d | %s |" % (icode(k), st, sum(tcount[k].values()), icode(firstc[k])))
        w("")
    w("Input files: " + ", ".join("%s (%s lines, %s broken)" % (icode(f), num(file_stats.get(f, Counter())["lines"]),
                                                              num(file_stats.get(f, Counter())["broken"]))
                                  for f in inputs) if inputs else "Input files: none found")
    w("")
    meta_all = [(r, k) for s in sessions for r, k in analyses[s.key]["meta"]]
    w("- Records with text left out (isMeta / isCompactSummary): %d" % len(meta_all))
    w("- Thinking blocks (not shown): %d" % sum(analyses[s.key]["thinking"] for s in sessions))
    w("- `<system-reminder>` blocks removed from quoted text: %d" % SYSREM_COUNT[0])
    w("- Failure-signal patterns: " + ", ".join(l for l, _ in FAILURE_SIGNALS) +
      ". Not searched: output of " + ", ".join(sorted(CONTENT_TOOLS)) + ".")
    w("")
    skip = {"Records with an unknown type (counted, not analyzed)"}
    if not [c for c in notes.items if c not in skip]:
        w("No other problems found.")
    for cat, items in notes.items.items():
        if cat in skip:
            continue
        w("- %s: %d" % (cat, len(items)))
        for where, detail in (items if not lim else items[:lim]):
            w("  - %s%s" % (icode(where), (" — " + clean(one_line(detail, 200))) if detail else ""))
        if lim and len(items) > lim:
            w("  - (+%d more)" % (len(items) - lim))
    w("")
    body = "\n".join(L)
    red = ", ".join("%s=%d" % kv for kv in sorted(REDACTIONS.items())) or "none"
    body += "\nRedactions made in this report: %s.\n" % red
    return body


def skill_names_all(R):
    out = set()
    for k, lst in R["available_skills"].items():
        for r, names, cnt in lst:
            out.update(x for x in names if isinstance(x, str))
    return out


def skill_names_last(R):
    last = None
    for k, lst in R["available_skills"].items():
        if lst:
            last = lst[-1][1]
    return last or []


def render_turn_short(w, s, A, R, t, args):
    tid = R["rec_task"].get(id(t.prompt)) if t.prompt is not None else None
    if t.prompt is None:
        w("#### Turn 0 — before the first human prompt — phase: %s" % getattr(t, "phase", ""))
    else:
        w("#### Turn %d — %s%s — phase: %s" % (t.index, icode(t.prompt.cite), (" — task " + tid) if tid else "",
                                              getattr(t, "phase", "")))
    w("")
    good = [d for d, c in t.td if isinstance(d, (int, float)) and not isinstance(d, bool)]
    thinking = sum(1 for r in t.recs if r.type == "assistant" for b in blocks(r)
                   if b.get("type") in ("thinking", "redacted_thinking"))
    meta = sum(1 for r in t.recs if r.type == "user" and (r.obj.get("isMeta") is True or
                                                         r.obj.get("isCompactSummary") is True))
    w("Active time %s · tokens in/out/cache write/cache read %s · %d thinking blocks · %d records with text left out%s" % (
        fmt_ms(sum(good)) if good else "not recorded", " / ".join(tok_cells(t.tok_main)), thinking, meta,
        (" · %d sidechain records" % len(t.side_recs)) if t.side_recs else ""))
    w("")
    if t.prompt is not None:
        txt = clean(user_text(t.prompt))
        w("**Prompt** (%s):" % (t.prompt.ts or "time not found"))
        w("")
        w(quote_block(txt) if txt.strip() else "> (empty)")
        w("")
    shown_results = set()
    for r in t.recs:
        if r is t.prompt:
            continue
        o = r.obj
        if r.type == "assistant":
            for b in blocks(r):
                bt = b.get("type")
                if bt == "text":
                    tx = clean(to_text(b.get("text")))
                    if tx.strip():
                        w("- %s %s **agent:** %s" % (hms(r), icode(r.cite), one_line(tx, args.text_chars)))
                elif bt == "tool_use":
                    c = A["calls"].get(b.get("id"))
                    if not c:
                        continue
                    res = c["results"][0] if c["results"] else None
                    if res:
                        shown_results.add(id(res["block"]))
                        rr = "→ %s%s, %s, %s" % (
                            "is_error " if res["is_error"] else "",
                            icode(res["rec"].cite),
                            fmt_ms(dt_diff_ms(r.dt, res["rec"].dt)) if r.dt and res["rec"].dt else "time not recorded",
                            result_summary(res))
                    else:
                        rr = "→ no result found"
                    iss = [it["id"] for it in R["issues"] if res and it["rec"] is res["rec"] and it["call"] is c]
                    w("- %s %s **%s** %s %s%s" % (hms(r), icode(r.cite), c["name"], call_summary(c), rr,
                                                  (" [" + ", ".join(iss) + "]") if iss else ""))
        elif r.type == "user":
            if o.get("isMeta") is True or o.get("isCompactSummary") is True:
                continue
            for b in blocks(r):
                bt = b.get("type")
                if bt == "tool_result" and id(b) not in shown_results:
                    c = A["calls"].get(b.get("tool_use_id"))
                    if c is None:
                        w("- %s %s result without a matching call: %s" % (hms(r), icode(r.cite),
                                                                          icode(clean(one_line(result_text(b), 140)))))
                elif bt == "text":
                    tx = to_text(b.get("text"))
                    if not tx.strip():
                        continue
                    cm = CMD_NAME_RE.search(tx)
                    so = CMD_STDOUT_RE.search(tx)
                    if cm:
                        am = CMD_ARGS_RE.search(tx)
                        w("- %s %s **slash command** %s %s" % (hms(r), icode(r.cite), icode(cm.group(1).strip()),
                                                               icode(clean(am.group(1).strip())) if am and am.group(1).strip() else ""))
                    elif so:
                        w("- %s %s command output: %s" % (hms(r), icode(r.cite), icode(clean(one_line(so.group(1), 200)))
                                                          if so.group(1).strip() else "(empty)"))
                    else:
                        org = o.get("turnOrigin")
                        w("- %s %s user-role text (turnOrigin %s): %s" % (
                            hms(r), icode(r.cite), to_text(org) if org is not None else "not present",
                            icode(clean(one_line(tx, 200)))))
        elif r.type == "system":
            st = o.get("subtype")
            if st == "turn_duration":
                w("- %s %s turn_duration %s" % (hms(r), icode(r.cite), fmt_ms(o.get("durationMs"))))
            else:
                ct = to_text(o.get("content"))
                cm = CMD_NAME_RE.search(ct)
                so = CMD_STDOUT_RE.search(ct)
                if cm:
                    am = CMD_ARGS_RE.search(ct)
                    txt = "**slash command** %s %s" % (icode(cm.group(1).strip()),
                                                      icode(clean(am.group(1).strip())) if am and am.group(1).strip() else "")
                elif so:
                    txt = "command output: " + (icode(clean(one_line(so.group(1), 200))) if so.group(1).strip() else "(empty)")
                else:
                    txt = "system %s: %s" % (to_text(st) or "record", icode(clean(one_line(ct, 200))) if ct else "(no content)")
                w("- %s %s %s" % (hms(r), icode(r.cite), txt))
    w("")


def render_turn(w, s, A, t, maxc, lim, include_thinking):
    if t.prompt is None:
        w("#### Turn 0 — records before the first human prompt")
    else:
        w("#### Turn %d — %s" % (t.index, icode(t.prompt.cite)))
    w("")
    dts = [r for r in t.recs if r.dt]
    start = t.prompt if t.prompt is not None and t.prompt.dt else (dts[0] if dts else None)
    end = dts[-1] if dts else None
    good = [d for d, c in t.td if isinstance(d, (int, float)) and not isinstance(d, bool)]
    w("| Item | Value |")
    w("|---|---|")
    w("| Prompt origin | %s |" % (cell(t.origin, 120) if t.origin else "no prompt"))
    w("| Start | %s |" % ("%s (%s)" % (start.ts, icode(start.cite)) if start else "not found"))
    w("| Last main-chain record | %s |" % ("%s (%s)" % (end.ts, icode(end.cite)) if end else "not found"))
    w("| Active time (turn_duration) | %s |" % (
        "%s (%s)" % (fmt_ms(sum(good)), cites([c for d, c in t.td], lim)) if good
        else "not recorded" + (" (turn interrupted: %s)" % cites(t.interrupts, lim)
                               if t.interrupts else "")))
    w("| Tokens, main chain (in / out / cache write / cache read) | %s |" % " / ".join(tok_cells(t.tok_main)))
    if t.side_recs:
        w("| Tokens, sidechain records in this turn window | %s |" % " / ".join(tok_cells(t.tok_side)))
    w("| Models | %s |" % (", ".join(icode(m) for m in sorted(t.models)) or "not found"))
    w("")
    if t.prompt is not None:
        txt = clean(user_text(t.prompt))
        w("**Prompt** (%s, %s):" % (icode(t.prompt.cite), t.prompt.ts or "time not found"))
        w("")
        w(quote_block(txt) if txt.strip() else "> (empty)")
        w("")
    n = 0
    for r in t.recs:
        if r is t.prompt:
            continue
        o = r.obj
        head = "%s · %s" % (icode(r.cite), r.ts or "time not found")
        if r.type == "assistant":
            for b in blocks(r):
                bt = b.get("type")
                if bt == "text":
                    tx = clean(to_text(b.get("text")))
                    if not tx.strip():
                        continue
                    n += 1
                    w("**E%d** · %s · **Agent text**" % (n, head))
                    w("")
                    w(quote_block(tx))
                    w("")
                elif bt == "tool_use":
                    n += 1
                    nm = base_tool(b.get("name"))
                    w("**E%d** · %s · **Tool call** `%s` (%s)" % (n, head, nm,
                                                                 icode(to_text(b.get("id")))))
                    w("")
                    for ln in render_input(nm, b.get("input"), maxc):
                        w(ln)
                    w("")
                elif bt in ("thinking", "redacted_thinking"):
                    n += 1
                    if include_thinking and bt == "thinking":
                        w("**E%d** · %s · **Thinking**" % (n, head))
                        w("")
                        w(quote_block(clean(to_text(b.get("thinking")))))
                    else:
                        w("**E%d** · %s · Thinking block (%d characters, not shown)" % (
                            n, head, len(to_text(b.get("thinking") or b.get("data")))))
                    w("")
                else:
                    n += 1
                    w("**E%d** · %s · Assistant block of type %s (not shown)" % (
                        n, head, icode(to_text(bt))))
                    w("")
        elif r.type == "user":
            if o.get("isMeta") is True or o.get("isCompactSummary") is True:
                n += 1
                w("**E%d** · %s · User-role record with %s; content left out" % (
                    n, head, "isMeta" if o.get("isMeta") is True else "isCompactSummary"))
                w("")
                continue
            for b in blocks(r):
                bt = b.get("type")
                if bt == "tool_result":
                    n += 1
                    c = A["calls"].get(b.get("tool_use_id"))
                    after = ""
                    if c and c["rec"].dt and r.dt:
                        after = ", %s after the call" % fmt_ms(dt_diff_ms(c["rec"].dt, r.dt))
                    w("**E%d** · %s · **Tool result** for %s (call %s), is_error: %s%s" % (
                        n, head, icode(c["name"]) if c else "unclassified (no matching call)",
                        icode(c["rec"].cite) if c else "not found",
                        str(b.get("is_error") is True).lower(), after))
                    w("")
                    w(fence(trunc(clean(result_text(b)), maxc)))
                    w("")
                elif bt == "text":
                    tx = to_text(b.get("text"))
                    if not tx.strip():
                        continue
                    n += 1
                    so = CMD_STDOUT_RE.search(tx)
                    label = "Local command output" if so else "Other user-role text"
                    org = o.get("turnOrigin")
                    w("**E%d** · %s · %s (turnOrigin: %s)" % (
                        n, head, label, to_text(org) if org is not None else "not present"))
                    w("")
                    w(quote_block(clean(so.group(1) if so else tx)) or "> (empty)")
                    w("")
                elif bt == "image":
                    n += 1
                    w("**E%d** · %s · Image (not shown)" % (n, head))
                    w("")
        elif r.type == "system":
            n += 1
            st = o.get("subtype")
            if st == "turn_duration":
                w("**E%d** · %s · System turn_duration: %s" % (n, head, fmt_ms(o.get("durationMs"))))
            else:
                w("**E%d** · %s · System record, subtype %s, level %s: %s" % (
                    n, head, icode(to_text(st)) if st is not None else "none",
                    to_text(o.get("level")) or "none",
                    icode(clean(one_line(to_text(o.get("content")), 400)))
                    if o.get("content") else "(no content)"))
            w("")
    if n == 0:
        w("No agent messages, tool calls or results recorded in this turn.")
        w("")
    if t.side_recs:
        w("Sidechain (subagent) records in this turn's time window: %d, %s to %s (see section 9)." % (
            len(t.side_recs), icode(t.side_recs[0].cite), icode(t.side_recs[-1].cite)))
        w("")
    if t.msgs:
        w("API messages in this turn (main chain, each `message.id` once):")
        w("")
        w("| message.id | Model | Lines | Input | Output | Cache write | Cache read |")
        w("|---|---|---|---|---|---|---|")
        for k in t.msgs:
            mi = A["msgs"][k]
            tk = zero_tokens()
            add_usage(tk, mi["usage"])
            cells = " | ".join(tok_cells(tk)) if isinstance(mi["usage"], dict) else \
                " | ".join(["not found"] * 4)
            w("| %s | %s | %s | %s |" % (icode(k), icode(mi["model"]),
                                        cites([r.cite for r in mi["recs"]], 6), cells))
        w("")


CSV_COLS = ["session", "session_id", "turn", "task", "phase", "prompt_citation", "prompt_origin",
            "slash_command", "start_time", "end_time", "wall_duration_ms",
            "active_duration_ms", "turn_duration_citations", "interrupted",
            "input_tokens", "output_tokens", "cache_write_tokens", "cache_read_tokens",
            "sidechain_input_tokens", "sidechain_output_tokens",
            "sidechain_cache_write_tokens", "sidechain_cache_read_tokens",
            "api_messages", "models", "agent_text_blocks", "tool_calls",
            "tool_errors", "failure_signal_lines", "sidechain_records", "prompt_preview"]


def write_csv(path, sessions, analyses, R):
    with open(path, "w", newline="", encoding="utf-8") as fh:
        wr = csv.writer(fh, lineterminator="\n")
        wr.writerow(CSV_COLS)
        for s in sessions:
            A = analyses[s.key]
            for t in A["turns"]:
                dts = [r for r in t.recs if r.dt]
                start = t.prompt if t.prompt is not None and t.prompt.dt else (dts[0] if dts else None)
                end = dts[-1] if dts else None
                good = [d for d, c in t.td if isinstance(d, (int, float)) and not isinstance(d, bool)]
                wr.writerow([
                    s.short, s.key, t.index,
                    R["rec_task"].get(id(t.prompt), "") if t.prompt is not None else "",
                    getattr(t, "phase", ""),
                    t.prompt.cite if t.prompt is not None else (t.recs[0].cite if t.recs else ""),
                    t.origin or "no prompt (records before first human prompt)",
                    t.slash or "",
                    start.ts if start else "not found", end.ts if end else "not found",
                    dt_diff_ms(start.dt, end.dt) if start and end else "not found",
                    int(round(sum(good))) if good else "not recorded",
                    " ".join(c for d, c in t.td),
                    "yes" if t.interrupts else "no",
                    t.tok_main["input"], t.tok_main["output"],
                    t.tok_main["cache_write"], t.tok_main["cache_read"],
                    t.tok_side["input"], t.tok_side["output"],
                    t.tok_side["cache_write"], t.tok_side["cache_read"],
                    len(t.msgs), " ".join(sorted(t.models)), t.text_blocks, t.tool_calls,
                    t.tool_errors, t.signals, len(t.side_recs),
                    clean(one_line(user_text(t.prompt), 200)) if t.prompt is not None else "",
                ])


def write_issues_csv(path, R, analyses):
    with open(path, "w", newline="", encoding="utf-8") as fh:
        wr = csv.writer(fh, lineterminator="\n")
        wr.writerow(["id", "citation", "time", "session", "task", "phase", "category", "rule", "kind", "tool",
                     "call_citation", "command_or_description", "line", "agent_next_text",
                     "agent_next_citation"])
        for it in R["issues"]:
            c = it["call"]
            nx = analyses[it["s"].key]["next_text"].get(id(it["rec"]))
            desc = to_text(g(c, "input", "description")) if c else ""
            wr.writerow([it["id"], it["rec"].cite, it["rec"].ts or "", it["s"].short,
                         R["rec_task"].get(id(it["rec"]), ""), R["phase_of"].get(id(it["rec"]), ""), it["cat"], it["rule"], it["kind"],
                         c["name"] if c else "", c["rec"].cite if c else "",
                         clean(one_line(desc or it["cmd"], 300)), clean(one_line(it["line"], 300)),
                         clean(one_line(nx[0], 400)) if nx else "", nx[1] if nx else ""])


def write_skills_csv(path, R):
    with open(path, "w", newline="", encoding="utf-8") as fh:
        wr = csv.writer(fh, lineterminator="\n")
        wr.writerow(["citation", "time", "from_run_start", "phase", "task", "chain", "kind", "skill_or_plugin",
                     "detail"])
        for e in R["events"]:
            r = e["rec"]
            wr.writerow([r.cite, r.ts or ("approx " + R["approx"][id(r)].ts if R["approx"].get(id(r)) else ""),
                         offset_str(R, r), R["phase_of"].get(id(r), ""), R["rec_task"].get(id(r), ""),
                         "sidechain" if r.side else "main", e["kind"], clean(e["name"]),
                         clean(one_line(e["detail"], 2000))])


# --------------------------------------------------------------------------
# Main
# --------------------------------------------------------------------------

def report_folder_name(name, R, sessions):
    """agent_report_<name>_<run start in UTC>_<session prefix>; built only from the logs, so the
    same logs always give the same folder."""
    parts = ["agent_report"]
    safe = re.sub(r"[^A-Za-z0-9._-]+", "-", name or "").strip("-.")
    if safe:
        parts.append(safe[:40])
    rs = R.get("run_start_rec")
    if rs is None:
        dts = [r for s in sessions for r in s.recs if r.dt]
        rs = min(dts, key=lambda r: r.dt) if dts else None
    if rs is not None and rs.dt is not None:
        parts.append(rs.dt.strftime("%Y-%m-%dT%H%MZ"))
        parts.append(rs.sid[:8] if rs.sid else "")
    else:
        parts.append("no-timestamps")
    return "_".join(p for p in parts if p)


def main(argv=None):
    ap = argparse.ArgumentParser(
        description="Turn Claude Code session logs (.jsonl) into AGENT_LOG.md, turns.csv and issues.csv.")
    ap.add_argument("logs", nargs="+",
                    help="folder of .jsonl files (all *.jsonl in it are read) or .jsonl files")
    ap.add_argument("--out", required=True,
                    help="parent folder; the report goes into a new sub-folder named "
                         "agent_report_<name>_<run start, UTC>_<session>")
    ap.add_argument("--no-subfolder", action="store_true",
                    help="write the files straight into --out instead of a named sub-folder")
    ap.add_argument("--name", default="", help="short run name shown in the report, e.g. MULTI")
    ap.add_argument("--recursive", action="store_true",
                    help="also read .jsonl files in sub-folders (e.g. subagent logs)")
    ap.add_argument("--detail", action="store_true",
                    help="also write AGENT_LOG_DETAIL.md with full tool inputs and outputs")
    ap.add_argument("--max-chars", type=int, default=2000,
                    help="detail log: cut tool inputs/outputs after this many characters (0 = never)")
    ap.add_argument("--text-chars", type=int, default=400,
                    help="turn log: cut agent text after this many characters (default 400)")
    ap.add_argument("--max-cites", type=int, default=50,
                    help="longest citation list printed before '+N more' (0 = no limit; default 50)")
    ap.add_argument("--run-start", default="",
                    help="citation of the human prompt where the run phase starts, e.g. 1e49c971:L28 "
                         "(default: the prompt whose turn has the most tool calls)")
    ap.add_argument("--include-thinking", action="store_true",
                    help="detail log: show the text of thinking blocks")
    args = ap.parse_args(argv)

    notes = Notes()
    files = collect_files(args.logs, args.recursive, notes)
    absf = [os.path.abspath(f) for f in files]
    if absf:
        try:
            base = os.path.commonpath([os.path.dirname(a) for a in absf])
            names = [os.path.relpath(a, base).replace(os.sep, "/") for a in absf]
        except ValueError:  # e.g. files on different Windows drives
            names = [a.replace(os.sep, "/") for a in absf]
    else:
        names = []
    file_stats = OrderedDict()
    all_recs = []
    for i, (f, nm) in enumerate(zip(files, names)):
        all_recs.extend(read_file(f, i, nm, notes, file_stats))
    if not files:
        notes.add("No .jsonl files found", " ".join(args.logs), "")

    sessions = build_sessions(all_recs, names, notes)
    analyses = OrderedDict()
    for s in sessions:
        analyses[s.key] = analyze_session(s, notes, args.include_thinking)
    R = analyze_run(sessions, analyses)
    compute_phases(sessions, analyses, R, args.run_start, notes)
    R["events"] = skill_events(sessions, analyses, R)

    if not args.no_subfolder:
        args.out = os.path.join(args.out, report_folder_name(args.name, R, sessions))
    os.makedirs(args.out, exist_ok=True)
    report = render(sessions, analyses, R, names, file_stats, notes, args)
    with open(os.path.join(args.out, "AGENT_LOG.md"), "w", encoding="utf-8", newline="\n") as fh:
        fh.write(report)
    if args.detail:
        L = ["# Agent log, full detail" + (" — " + args.name if args.name else ""), "",
             "Companion to AGENT_LOG.md: every event with tool inputs and outputs (cut after %d "
             "characters). Same citation and redaction rules." % args.max_chars, ""]
        for s in sessions:
            A = analyses[s.key]
            L.append("## Session %s" % s.short)
            L.append("")
            for t in A["turns"]:
                render_turn(L.append, s, A, t, args.max_chars, args.max_cites, args.include_thinking)
        with open(os.path.join(args.out, "AGENT_LOG_DETAIL.md"), "w", encoding="utf-8", newline="\n") as fh:
            fh.write("\n".join(L) + "\n")
    write_csv(os.path.join(args.out, "turns.csv"), sessions, analyses, R)
    write_issues_csv(os.path.join(args.out, "issues.csv"), R, analyses)
    write_skills_csv(os.path.join(args.out, "skills.csv"), R)
    sys.stdout.write("Read %d file(s), %d session(s). Report folder: %s\nFiles: %s\n" % (
        len(files), len(sessions), args.out, ", ".join(n for n in
                                             ["AGENT_LOG.md", "turns.csv", "issues.csv", "skills.csv"] +
                                             (["AGENT_LOG_DETAIL.md"] if args.detail else []))))
    return 0


if __name__ == "__main__":
    sys.exit(main())