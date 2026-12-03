"""Rise on the living duchy (rise-world-1) through the local host: new game, commands, views, the save store,
retries, stale tabs, and rebuilding a game from its saved log."""
import json
import shutil
import sys
import tempfile
import threading
import unittest
from pathlib import Path
from urllib.error import HTTPError
from urllib.request import Request, urlopen

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from server import Store, make_server  # noqa: E402
from living_rise import LivingRiseService, _clean_args  # noqa: E402


class LivingRiseHostTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.tmp = tempfile.TemporaryDirectory()
        cls.server = make_server(0, cls.tmp.name)
        cls.thread = threading.Thread(target=cls.server.serve_forever, daemon=True)
        cls.thread.start()
        cls.url = f'http://127.0.0.1:{cls.server.server_port}'
        cls.token = cls.call('/api/campaigns')['token']
        cls.made = cls.call('/api/living-rise/create', {'name': 'Synthetic founding', 'founder_name': 'Aldith',
                                                        'company': 'sibling', 'request_id': 'lr-create-1'})

    @classmethod
    def tearDownClass(cls):
        cls.server.shutdown(); cls.server.server_close(); cls.thread.join(); cls.tmp.cleanup()

    @classmethod
    def call(cls, path, data=None, token=True):
        headers = {'Content-Type': 'application/json'}
        if token and hasattr(cls, 'token'):
            headers['X-IRGS-Token'] = cls.token
        request = Request(cls.url + path, data=None if data is None else json.dumps(data).encode(), headers=headers)
        with urlopen(request, timeout=300) as response:
            return json.load(response)

    def refused(self, path, data=None, token=True):
        with self.assertRaises(HTTPError) as caught:
            self.call(path, data, token)
        return caught.exception.code, json.load(caught.exception)['error']

    def view(self):
        return self.call('/api/living-rise/game/' + self.made['id'])

    def send(self, request, verb, args=None, revision=None):
        return self.call('/api/living-rise/command', {'id': self.made['id'], 'request_id': request, 'verb': verb,
                                                      'args': args or {},
                                                      'revision': self.view()['revision'] if revision is None else revision})

    def test_1_new_game_is_saved_and_listed(self):
        g = self.view()
        self.assertEqual(g['kind'], 'living-rise')
        self.assertEqual(g['revision'], 0)
        self.assertEqual([m['name'] for m in g['household']['members'] if m['player']], ['Aldith'])
        self.assertEqual(len(g['household']['members']), 2)
        for key in ('household', 'people', 'map', 'market', 'council', 'known', 'verbs', 'freetext_verbs'):
            self.assertIn(key, g)
        self.assertTrue(any(k['kind'] == 'grant' for k in g['known']))
        folder = Path(self.tmp.name)
        record = json.loads((folder / (self.made['id'] + '.json')).read_text())
        self.assertNotIn('state', record)
        self.assertEqual(record['living-rise']['log'], [])
        self.assertTrue((folder / 'living-rise' / (self.made['id'] + '.json.gz')).exists())
        listed = self.call('/api/campaigns')['campaigns']
        self.assertIn({'id': self.made['id'], 'name': 'Synthetic founding', 'revision': 0, 'kind': 'living-rise'}, listed)
        # the same creation request is not played twice; different choices under it are refused
        again = self.call('/api/living-rise/create', {'name': 'Synthetic founding', 'founder_name': 'Aldith',
                                                      'company': 'sibling', 'request_id': 'lr-create-1'})
        self.assertTrue(again['creation_replayed'])
        code, error = self.refused('/api/living-rise/create', {'name': 'Other', 'request_id': 'lr-create-1'})
        self.assertEqual(code, 400)
        # the ordinary story view does not try to read it
        code, error = self.refused('/api/playthrough/' + self.made['id'])
        self.assertIn('living Rise', error)

    def test_2_commands_are_kept_once(self):
        out = self.send('w-1', 'wait', {'hours': 3})
        self.assertTrue(out['receipt']['committed'])
        g = self.view()
        self.assertEqual(g['hour'], 3)
        revision = g['revision']
        again = self.send('w-1', 'wait', {'hours': 3}, revision=0)  # a retry, even from a stale page
        self.assertTrue(again['replayed'])
        self.assertEqual(again['receipt'], out['receipt'])
        self.assertEqual(self.view()['revision'], revision)
        code, error = self.refused('/api/living-rise/command', {'id': self.made['id'], 'request_id': 'w-1',
                                                                 'verb': 'wait', 'args': {'hours': 4}, 'revision': revision})
        self.assertIn('different command', error)
        code, error = self.refused('/api/living-rise/command', {'id': self.made['id'], 'request_id': 'w-2',
                                                                 'verb': 'wait', 'args': {'hours': 1}, 'revision': 0})
        self.assertIn('another tab', error)

    def test_3_free_text_travel_and_council(self):
        asked = self.send('a-1', 'act', {'text': 'I punch the steward in the mouth'})['receipt']
        self.assertFalse(asked['committed'])
        self.assertEqual(asked['result']['status'], 'clarify')
        said = self.send('a-2', 'act', {'text': 'I say "the barley looks well" to Rowan'})['receipt']
        self.assertTrue(said['committed'])
        g = self.view()
        to = min((s for s in g['map']['settlements'] if s['road_hours_from_you']), key=lambda s: s['road_hours_from_you'])
        self.send('g-1', 'go', {'to': to['id']})
        self.assertEqual(self.view()['at'], to['id'])
        help_ = self.send('h-1', 'ask_help')['receipt']
        self.assertTrue(help_['committed'])
        self.assertIn('asked', help_['result'])
        self.send('g-2', 'go', {'to': g['map']['home']})
        self.assertEqual(self.view()['at'], g['map']['home'])
        nowhere = self.send('g-3', 'go', {'to': 'nowhere'})['receipt']
        self.assertEqual(nowhere['result']['moved'], False)

    def test_4_a_restarted_host_resumes_and_rebuilds_from_the_log(self):
        self.send('r-1', 'routine', {'follow': True})
        self.send('w-3', 'wait', {'days': 1})
        g = self.view()
        store = Store(self.tmp.name)
        fresh = LivingRiseService(store)  # as after a restart: nothing in memory
        self.assertEqual(fresh.view(self.made['id'])['day'], g['day'])
        # lose the game file: the engine rebuilds the same game from its start and the saved log
        path = fresh.game_path(self.made['id'])
        kept = path.with_name('kept.gz')
        shutil.move(path, kept)
        try:
            rebuilt = LivingRiseService(store).view(self.made['id'])
            self.assertEqual((rebuilt['day'], rebuilt['hour'], rebuilt['revision']), (g['day'], g['hour'], g['revision']))
            self.assertEqual(rebuilt['last_receipt']['digest'], g['last_receipt']['digest'])
        finally:
            if kept.exists():
                kept.unlink()

    def test_5_only_listed_commands_and_arguments(self):
        verbs = {'wait', 'act', 'go', 'routine', 'ask_help'}
        for verb, args in (('wait', {}), ('wait', {'days': 31}), ('wait', {'hours': -1}), ('wait', {'until': 'dawn'}),
                           ('act', {'text': ''}), ('act', {'text': 'hi', 'interpretation': {}}), ('go', {'to': '../x'}),
                           ('routine', {'follow': 'yes'}), ('ask_help', {'x': 1}), ('teleport', {})):
            with self.assertRaises(ValueError, msg=(verb, args)):
                _clean_args(verb, args, verbs)
        self.assertEqual(_clean_args('wait', {'until': 'event'}, verbs), {'until': 'event', 'max_days': 30})
        self.assertEqual(_clean_args('buy', {'material': 'salt', 'grams': 500}, verbs | {'buy'}),
                         {'material': 'salt', 'grams': 500})
        code, _ = self.refused('/api/living-rise/game/' + self.made['id'], token=False)
        self.assertEqual(code, 403)


if __name__ == '__main__':
    unittest.main()
