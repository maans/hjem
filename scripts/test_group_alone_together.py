import json
from pathlib import Path
import unittest
from group_alone_together import OLD, NEW, grouped, update

SOURCE = Path(__file__).with_name('scores').joinpath('alone-together.abc').read_text()


class Sections(unittest.TestCase):
    def test_only_the_group_directive_changes(self):
        old = SOURCE.replace(NEW, OLD) + '\n% later rehearsal note\n'
        new = grouped(old)
        self.assertEqual(new.replace(NEW, OLD), old)
        self.assertEqual(grouped(new), new)

    def test_other_fields_and_tiddlers_are_preserved(self):
        original = {'title': 'Alone Together', 'abc-source': SOURCE.replace(NEW, OLD),
                    'abc-accompaniment': '{"volume":42}', 'text': 'Keep rehearsal notes'}
        other = {'title': 'Other tune', 'text': 'untouched'}
        html = '<script class="tiddlywiki-tiddler-store" type="application/json">' + json.dumps([original, other]) + '</script>'
        result, count = update(html)
        self.assertEqual(count, 1)
        rows = json.loads(result.split('>', 1)[1].rsplit('<', 1)[0])
        self.assertEqual(rows[1], other)
        self.assertEqual(rows[0], dict(original, **{'abc-source': SOURCE}))
        self.assertEqual(update(result), (result, 1))

    def test_other_arrangements_are_not_rewritten(self):
        self.assertIsNone(grouped('X:1\nK:C\nCDEF|'))
        with self.assertRaises(ValueError):
            grouped(SOURCE.replace('Trompet 1', 'Other instrument'))


if __name__ == '__main__':
    unittest.main()
