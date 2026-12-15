"""Tests for check-public.py. Every forbidden sample is assembled at run time so this
file passes the check it tests."""
import contextlib
import importlib.util
import io
import pathlib
import subprocess
import tempfile
import unittest

HERE = pathlib.Path(__file__).resolve().parent
spec = importlib.util.spec_from_file_location('check_public', HERE / 'check-public.py')
cp = importlib.util.module_from_spec(spec)
spec.loader.exec_module(cp)

AT = '@'
NOREPLY = 'someone' + AT + 'users.noreply.' + 'github.com'


def kinds(text):
    return [k for k, _ in cp.shape_hits(text)]


class ShapeClasses(unittest.TestCase):
    def test_frequency(self):
        self.assertEqual(kinds('tone at 123 ' + 'Hz'), ['frequency'])
        self.assertEqual(kinds('tone at 1.5 ' + 'kHz'), ['frequency'])
        self.assertEqual(kinds('48 ' + 'kHz and 48000 ' + 'Hz and 16 ' + 'kHz and 16000 ' + 'Hz'), [])
        self.assertEqual(kinds('48 ' + 'Hz'), ['frequency'])
        for text in ('123 ' + 'hz', '123' + 'HZ', '1.5 ' + 'khz', '1.5 k ' + 'Hz', '2 kilo' + 'hertz', '123 ' + 'hertz'):
            self.assertEqual(kinds(text), ['frequency'], text)
        self.assertEqual(kinds('48 ' + 'khz and 16000 ' + 'HZ'), [])

    def test_history_reads_an_added_line_that_starts_with_two_pluses(self):
        lan = '192.' + '168.1.'
        log = '\n'.join([
            'commit ' + '0' * 40, 'Author: t <' + NOREPLY + '>', '', '    msg', '',
            'diff --git a/f b/f', '--- a/f', '+++ b/f', '@@ -0,0 +1,2 @@',
            '+++ ' + lan + '5', '+host ' + lan + '9',
        ])
        found = [m for _, m in cp.history_findings(log, set(), [])]
        self.assertEqual(found, [f"lan-address '{lan}5'", f"lan-address '{lan}9'"])

    def test_email(self):
        self.assertEqual(kinds('write to jane.doe' + AT + 'mail.' + 'com'), ['email'])
        self.assertEqual(kinds(NOREPLY), [])
        self.assertEqual(kinds('a' + AT + 'example.' + 'com'), [])
        self.assertEqual(kinds('pkg' + AT + '1.2.3 and logo' + AT + '2x.png'), [])

    def test_local_path(self):
        self.assertEqual(kinds('/' + 'Users/jane/work/x'), ['local-path'])
        self.assertEqual(kinds('/' + 'home/jane/x'), ['local-path'])
        self.assertEqual(kinds('C:\\' + 'Users\\jane\\x'), ['local-path'])
        self.assertEqual(kinds('/usr/local/bin and ~/work and /' + 'Users/<name>/'), [])

    def test_lan_address(self):
        for ip in ('10.' + '1.2.3', '172.' + '16.0.9', '172.' + '31.9.9', '192.' + '168.1.20'):
            self.assertEqual(kinds('host ' + ip), ['lan-address'], ip)
        for ip in ('127.0.0.1', '0.0.0.0', '172.32.0.1', '8.8.8.8', '1.10.2.3.4'):
            self.assertEqual(kinds('host ' + ip), [], ip)

    def test_machine_name(self):
        self.assertEqual(kinds('ssh dev-box.' + 'local'), ['machine-name'])
        self.assertEqual(kinds('Janes-' + 'MacBook-Pro'), ['machine-name'])
        self.assertEqual(kinds('CLAUDE.' + 'local.md and localhost'), [])

    def test_credential(self):
        samples = [
            '-----BEGIN ' + 'RSA PRIV' + 'ATE KEY-----',
            'AK' + 'IA' + 'ABCDEFGHIJKLMNOP',
            'gh' + 'p_' + 'a' * 36,
            'github_' + 'pat_' + 'A' * 30,
            's' + 'k-' + 'a1' * 12,
            'AI' + 'za' + 'B' * 35,
        ]
        for s in samples:
            self.assertEqual(kinds('x = ' + s), ['credential'], s)
        self.assertEqual(kinds('task-' + 'a1' * 12 + ' ghp_short AKIA_short'), [])


class Allowlist(unittest.TestCase):
    def test_exact_text_and_glob(self):
        text = 'at 123 ' + 'Hz'
        allow = [('docs/*.md', '123 ' + 'Hz')]
        self.assertEqual(list(cp.shape_findings(text, 'docs/a.md', allow)), [])
        self.assertTrue(list(cp.shape_findings(text, 'src/a.md', allow)))
        self.assertTrue(list(cp.shape_findings('at 124 ' + 'Hz', 'docs/a.md', allow)))

    def test_load_allow(self):
        with tempfile.TemporaryDirectory() as d:
            f = pathlib.Path(d) / 'allow.txt'
            f.write_text('# c\n\na/*\tfoo bar\n', encoding='utf-8')
            self.assertEqual(cp.load_allow(f), [('a/*', 'foo bar')])
            self.assertEqual(cp.load_allow(pathlib.Path(d) / 'none'), [])


class Entry(unittest.TestCase):
    def run_main(self, args, files=None, deny_text='', allow_text=''):
        with tempfile.TemporaryDirectory() as d:
            root = pathlib.Path(d)
            (root / 'tools').mkdir()
            (root / 'tools' / 'public-deny.sha256').write_text(deny_text, encoding='utf-8')
            (root / 'tools' / 'public-allow.txt').write_text(allow_text, encoding='utf-8')
            for name, body in (files or {}).items():
                (root / name).write_text(body, encoding='utf-8')
            saved = cp.ROOT, cp.DENY, cp.ALLOW
            cp.ROOT, cp.DENY, cp.ALLOW = root, root / 'tools' / 'public-deny.sha256', root / 'tools' / 'public-allow.txt'
            out, err = io.StringIO(), io.StringIO()
            try:
                with contextlib.redirect_stdout(out), contextlib.redirect_stderr(err):
                    code = cp.main(args)
            finally:
                cp.ROOT, cp.DENY, cp.ALLOW = saved
            return code, out.getvalue()

    def test_clean_tree_is_zero(self):
        self.assertEqual(self.run_main([], {'a.txt': 'hello'})[0], 0)

    def test_shape_in_tree_is_one(self):
        code, out = self.run_main([], {'a.txt': 'x 192.' + '168.0.5'})
        self.assertEqual(code, 1)
        self.assertIn('lan-address', out)

    def test_allowlist_lets_one_entry_pass(self):
        code, _ = self.run_main([], {'a.txt': 'x 192.' + '168.0.5'}, allow_text='a.txt\t192.' + '168.0.5\n')
        self.assertEqual(code, 0)

    def test_deny_list_still_works(self):
        deny = cp.digest('forbiddenword') + '  # t\n'
        self.assertEqual(self.run_main([], {'a.txt': 'a forbiddenword b'}, deny)[0], 1)
        self.assertEqual(self.run_main([], {'a.txt': 'fine'}, deny)[0], 0)

    def test_usage_is_two_and_hash_is_zero(self):
        self.assertEqual(self.run_main(['--bogus'])[0], 2)
        code, out = self.run_main(['--hash', 'Term'])
        self.assertEqual(code, 0)
        self.assertTrue(out.startswith(cp.digest('term')))

    def test_history_scans_diffs_and_messages(self):
        git = ['git', '-c', 'user.name=t', '-c', 'user.email=' + NOREPLY]
        with tempfile.TemporaryDirectory() as d:
            root = pathlib.Path(d)
            (root / 'tools').mkdir()
            subprocess.run(git + ['init', '-q', str(root)], check=True)

            def commit(name, body, msg):
                (root / name).write_text(body, encoding='utf-8')
                subprocess.run(git + ['-C', str(root), 'add', '-A'], check=True)
                subprocess.run(git + ['-C', str(root), 'commit', '-q', '-m', msg], check=True)

            commit('a.txt', 'clean\n', 'first')
            saved = cp.ROOT, cp.DENY, cp.ALLOW
            cp.ROOT, cp.DENY, cp.ALLOW = root, root / 'none', root / 'none'
            try:
                def run():
                    with contextlib.redirect_stdout(io.StringIO()) as o:
                        return cp.main(['--history']), o.getvalue()
                self.assertEqual(run()[0], 0)
                commit('a.txt', 'clean\nkey ' + 'AK' + 'IA' + 'ABCDEFGHIJKLMNOP\n', 'second')
                code, out = run()
                self.assertEqual(code, 1)
                self.assertIn('credential', out)
                subprocess.run(git + ['-C', str(root), 'reset', '-q', '--hard', 'HEAD~1'], check=True)
                commit('b.txt', 'ok\n', 'see 10.0.0.' + '7 for it')
                self.assertIn('lan-address', run()[1])
            finally:
                cp.ROOT, cp.DENY, cp.ALLOW = saved


if __name__ == '__main__':
    unittest.main()
