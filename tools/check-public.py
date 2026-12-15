#!/usr/bin/env python3
"""Fail when a file that will be committed contains a denied term or a denied shape.

The term list (tools/public-deny.sha256) holds sha256 hashes only, so it can be public.
The shape checks cover six classes: frequency numbers, e-mail addresses, local absolute
paths, LAN addresses, machine names, key and credential shapes.
Exceptions are listed one by one in tools/public-allow.txt: a path glob, a tab, the exact
matched text. Added lines, commit messages and author lines are scanned in history.
  python3 tools/check-public.py            scan the working tree
  python3 tools/check-public.py --history  scan every diff and message in git history
  python3 tools/check-public.py --hash T   print the list line for term T
Exit codes: 0 clean, 1 a term or shape was found, 2 usage or IO error.
"""
import fnmatch
import hashlib
import pathlib
import re
import subprocess
import sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
DENY = ROOT / 'tools' / 'public-deny.sha256'
ALLOW = ROOT / 'tools' / 'public-allow.txt'
SKIP_DIRS = {'.git', 'node_modules', 'lib', 'vendor', '__pycache__'}
SKIP_FILES = {'CLAUDE.local.md'}
SKIP_PREFIX = ('.tstack/local/',)
SELF_LISTS = ('tools/public-deny.sha256', 'tools/public-allow.txt')
WORD = re.compile(r'[A-Za-z0-9]+')
CJK = re.compile(r'[㐀-鿿]+')


# Alternations are assembled from pieces so this file does not match its own patterns.
_NOT_TLD = {'png', 'jpg', 'jpeg', 'gif', 'webp', 'svg', 'ico', 'avif'}
_PLACEHOLDER_DOMAINS = {'example.com', 'example.org', 'example.net'}
_PLACEHOLDER_TLDS = {'example', 'test', 'invalid', 'localhost'}
_AUDIO_FACTS_HZ = {48000.0, 16000.0}

HZ = re.compile(r'(?<![\w.])(\d+(?:[.,]\d+)*)\s*(k|kilo)?\s*(?:hz|hertz)\b', re.I)
# A number assigned to a frequency-named key (`...Hz`, or lo/hi/low/high starting a longer name):
# the unit is in the name, so HZ above cannot see it. A sample-rate key is a format, not a band.
HZ_KEY = re.compile(r'\b((?:lo|hi|low|high)(?=[A-Z_])\w*|\w*(?:hz|HZ|Hz))\s*[:=]\s*(\d+(?:\.\d+)?)')
EMAIL = re.compile(r'[A-Za-z0-9._%+-]+@([A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.([A-Za-z]{2,}))\b')
PATH = re.compile('(?:/' + 'Us' + r'ers/|/ho' + r'me/)[^/\s<>*{}$]+/|[A-Za-z]:\\Us' + r'ers\\[^\\\s<>*{}$]+\\')
LAN = re.compile(r'(?<![\d.])(?:10(?:\.\d{1,3}){3}|172\.(?:1[6-9]|2\d|3[01])(?:\.\d{1,3}){2}'
                 r'|192\.168(?:\.\d{1,3}){2})(?!\.?\d)')
HOST = re.compile(r'\b[A-Za-z0-9-]+\.lo' + r'cal(?![\w-]|\.[A-Za-z0-9])'
                  r'|\b\w+[\'\u2019]?s[- ](?:Mac' + r'Book|iM' + r'ac|Mac[- ]?mini|Mac[- ]?Studio)\w*', re.I)
SECRET = re.compile('-----BEGIN (?:[A-Z]+ )*PRIV' + r'ATE KEY-----'
                    r'|\bAK' + r'IA[0-9A-Z]{16}\b'
                    r'|\bgh[pousr]_[A-Za-z0-9]{36,}'
                    r'|\bgithub_p' + r'at_[A-Za-z0-9_]{22,}'
                    r'|\bs' + r'k-[A-Za-z0-9_-]{20,}'
                    r'|\bAI' + r'za[0-9A-Za-z_-]{35}')


def shape_hits(text):
    """Return (class, matched text) for every denied shape in one line."""
    out = []
    for m in HZ.finditer(text):
        value = float(m.group(1).replace(',', '')) * (1000 if m.group(2) else 1)
        if value not in _AUDIO_FACTS_HZ:
            out.append(('frequency', m.group(0)))
    for m in HZ_KEY.finditer(text):
        if 'rate' not in m.group(1).lower() and float(m.group(2)) not in _AUDIO_FACTS_HZ:
            out.append(('frequency', m.group(0)))
    for m in EMAIL.finditer(text):
        domain, tld = m.group(1).lower(), m.group(2).lower()
        if (domain == 'users.noreply.github.com' or domain in _PLACEHOLDER_DOMAINS
                or tld in _PLACEHOLDER_TLDS or tld in _NOT_TLD):
            continue
        out.append(('email', m.group(0)))
    for name, rx in (('local-path', PATH), ('lan-address', LAN), ('machine-name', HOST),
                     ('credential', SECRET)):
        out.extend((name, m.group(0)) for m in rx.finditer(text))
    return out


def load_allow(path=None):
    path = ALLOW if path is None else path
    if not path.exists():
        return []
    out = []
    for line in path.read_text(encoding='utf-8').splitlines():
        if line.strip() and not line.lstrip().startswith('#') and '\t' in line:
            glob, text = line.split('\t', 1)
            out.append((glob.strip(), text.strip()))
    return out


def shape_findings(text, where, allow):
    for kind, matched in shape_hits(text):
        if any(fnmatch.fnmatchcase(where, g) and matched == t for g, t in allow):
            continue
        shown = matched[:6] + '...' if kind == 'credential' else matched
        yield kind, shown


def history_findings(log, deny, allow):
    """Yield (line number, message) for a `git log -p` text."""
    # in_header: between a `diff --git` line and its first hunk. Only there is `+++ ` a file
    # name; inside a hunk it is an added line whose own text starts with `++ `.
    where, in_diff, in_header = None, False, False
    for n, line in enumerate(log.splitlines(), 1):
        for h in hits(line, deny):
            yield n, f'denied term {h}'
        if re.fullmatch(r'commit [0-9a-f]{40}.*', line):
            where, in_diff, in_header = 'commit-message', False, False
            continue
        if line.startswith('diff --git '):
            in_diff, in_header, where = True, True, None
            continue
        if in_header and line.startswith('@@'):
            in_header = False
            continue
        if in_header and line.startswith('+++ '):
            where = line[4:].removeprefix('b/')
            continue
        if in_header:
            scanned = None
        elif in_diff:
            scanned = line[1:] if line.startswith('+') else None
        elif line.startswith('Author:') or line.startswith('    '):
            scanned = line
        else:
            scanned = None
        if scanned is not None and where:
            for kind, shown in shape_findings(scanned, where, allow):
                yield n, f'{kind} {shown!r}'


def digest(term):
    return hashlib.sha256(term.lower().encode('utf-8')).hexdigest()


def load():
    if not DENY.exists():
        return set()
    out = set()
    for line in DENY.read_text(encoding='utf-8').splitlines():
        line = line.split('#', 1)[0].strip()
        if line:
            out.add(line.split()[0])
    return out


def candidates(text):
    words = WORD.findall(text)
    for w in words:
        yield w
    for a, b in zip(words, words[1:]):
        yield a + '-' + b
        yield a + b
    for run in CJK.findall(text):
        for n in (2, 3, 4):
            for i in range(len(run) - n + 1):
                yield run[i:i + n]


def hits(text, deny):
    return sorted({digest(c)[:12] for c in candidates(text) if digest(c) in deny})


def tree_files():
    for p in sorted(ROOT.rglob('*')):
        rel = p.relative_to(ROOT).as_posix()
        if not p.is_file() or set(p.relative_to(ROOT).parts) & SKIP_DIRS:
            continue
        if p.name in SKIP_FILES or rel.startswith(SKIP_PREFIX) or rel in SELF_LISTS:
            continue
        yield p, rel


def main(argv):
    if len(argv) == 2 and argv[0] == '--hash':
        print(f'{digest(argv[1])}  # added by --hash')
        return 0
    if argv not in ([], ['--history']):
        print(__doc__, file=sys.stderr)
        return 2
    deny = load()
    allow = load_allow()
    found = 0
    if argv == ['--history']:
        log = subprocess.run(['git', '-C', str(ROOT), 'log', '-p', '--no-color', '--all'],
                             capture_output=True, text=True, errors='replace')
        if log.returncode != 0:
            print('check-public: git log failed', file=sys.stderr)
            return 2
        for n, msg in history_findings(log.stdout, deny, allow):
            print(f'history line {n}: {msg}')
            found += 1
    else:
        for p, rel in tree_files():
            try:
                text = p.read_text(encoding='utf-8')
            except (UnicodeDecodeError, OSError):
                continue
            for n, line in enumerate(text.splitlines(), 1):
                for h in hits(line, deny):
                    print(f'{rel}:{n}: denied term {h}')
                    found += 1
                for kind, shown in shape_findings(line, rel, allow):
                    print(f'{rel}:{n}: {kind} {shown!r}')
                    found += 1
            for h in hits(rel, deny):
                print(f'{rel}: denied term {h} in the path')
                found += 1
    print(f'check-public: {found} finding(s), {len(deny)} term(s) on the list, '
          f'{len(allow)} allowed exception(s)')
    return 1 if found else 0


if __name__ == '__main__':
    sys.exit(main(sys.argv[1:]))
