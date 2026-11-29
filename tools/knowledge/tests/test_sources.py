import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch
import manage

class SourceChecks(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)
        (self.root / 'app.js').touch()
        self.addCleanup(patch.stopall)
        patch.object(manage, 'ROOT', self.root).start()

    def check(self, source, kind='module', label=None, relation='dynamic_import', ignored=lambda p: False):
        nodes = [{'id':'app','source_file':'app.js'}, {'id':'module','source_file':source,'type':kind,'label':label or source}]
        edges = [{'source':'app','target':'module','relation':relation,'source_file':'app.js'}]
        return manage.checked_sources(nodes, edges, ignored)

    def test_dynamic_external_import(self):
        for module in ('gsap', '@capacitor/core', 'node:fs'):
            with self.subTest(module=module):
                self.assertEqual(self.check(module), ({'app.js'}, {module}))

    def test_missing_local_source(self):
        for path in ('missing.js', 'web-src/src/missing.js', '../escape', '/tmp/escape'):
            with self.subTest(path=path), self.assertRaises(AssertionError):
                self.check(path, kind='function')

    def test_invalid_module_provenance(self):
        for module in ('web-src/src/missing.js', '../escape', '/tmp/escape'):
            with self.subTest(module=module), self.assertRaises(AssertionError):
                self.check(module)
        with self.assertRaises(AssertionError):
            self.check('gsap', label='other')
        with self.assertRaises(AssertionError):
            self.check('gsap', relation='calls')

    def test_ignored_real_file_still_rejected(self):
        (self.root / 'gsap').touch()
        with self.assertRaises(AssertionError):
            self.check('gsap', ignored=lambda p: p.name == 'gsap')

    def test_edge_source_must_be_file(self):
        nodes = [{'id':'app','source_file':'app.js'}, {'id':'module','source_file':'gsap','label':'gsap','type':'module'}]
        edges = [{'source':'app','target':'module','relation':'dynamic_import','source_file':'gsap'}]
        with self.assertRaises(AssertionError):
            manage.checked_sources(nodes, edges, lambda p: False)

if __name__ == '__main__':
    unittest.main()
