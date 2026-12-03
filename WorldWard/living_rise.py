"""Host transport for Rise on the living duchy (engine profile rise-world-1, RISE_WORLD_API.md).

The engine decides every outcome. This module only:

- starts a game with the player's choices (rise_world.new_game);
- sends the player's commands (rise_world.command) and keeps the receipts the engine returns;
- shows the engine's views of what the founder can know, formatted for reading;
- keeps the game in the existing save store: a small record (id, name, revision, the command log) in the
  store folder, written after every command, and the engine's gzipped game beside it in
  ``<store>/living-rise/<id>.json.gz``. If the game file is ever missing or behind the record, the engine
  rebuilds the game from its start and the recorded log (rise_world.replay), so no accepted command is lost.

A loaded game is held in memory so that each command costs only the simulated time it plays.
"""
import copy
import hashlib
import json
import os
import re
import threading
from pathlib import Path

from irgs_reference import digest

KIND = 'living-rise'
COMPANIES = ('solo', 'sibling', 'family')
SEXES = ('female', 'male')
HELD_IN_MEMORY = 2
KNOWN_LIMIT = 300
_ID = re.compile(r'[A-Za-z0-9_-]{1,128}')


def _engine():
    import rise_world
    return rise_world


def _identity(value, what='request'):
    if not isinstance(value, str) or not _ID.fullmatch(value):
        raise ValueError(f'A stable {what} identity is required')
    return value


def _text(data, key, default, limit=80):
    value = data.get(key)
    if value is None or (isinstance(value, str) and not value.strip()):
        return default
    if not isinstance(value, str) or len(value.strip()) > limit:
        raise ValueError(f'Use 1 to {limit} characters for {key.replace("_", " ")}')
    return value.strip()


def _whole(args, key, low, high):
    value = args.get(key, 0)
    if type(value) is not int or not low <= value <= high:
        raise ValueError(f'{key} must be a whole number from {low} to {high}')
    return value


def _clean_args(verb, args, engine_verbs):
    """Only the arguments RISE_WORLD_API.md lists for each verb; the engine checks everything else."""
    if not isinstance(args, dict):
        raise ValueError('Command arguments must be an object')
    if verb == 'wait':
        if args.get('until') is not None:
            if set(args) - {'until', 'max_days'} or args['until'] != 'event':
                raise ValueError("Wait until 'event', or for hours or days")
            return {'until': 'event', 'max_days': _whole({'max_days': args.get('max_days', 30)}, 'max_days', 1, 30)}
        if set(args) - {'hours', 'days'}:
            raise ValueError('Wait takes hours or days')
        out = {'hours': _whole(args, 'hours', 0, 720), 'days': _whole(args, 'days', 0, 30)}
        if not out['hours'] and not out['days']:
            raise ValueError('Wait for at least one hour')
        if out['hours'] + out['days'] * 24 > 720:
            raise ValueError('Wait at most 30 days at a time')
        return {k: v for k, v in out.items() if v}
    if verb == 'act':
        if set(args) - {'text', 'confirmed'}:
            raise ValueError('Free text takes your words and, after a warning, your confirmation')
        text = args.get('text')
        if not isinstance(text, str) or not text.strip() or len(text) > 2000:
            raise ValueError('Write what your founder attempts, up to 2,000 characters')
        out = {'text': text.strip()}
        if args.get('confirmed') is not None:
            if type(args['confirmed']) is not bool:
                raise ValueError('Confirmation is yes or no')
            if args['confirmed']:
                out['confirmed'] = True
        return out
    if verb == 'go':
        if set(args) != {'to'} or not isinstance(args['to'], str) or not _ID.fullmatch(args['to']):
            raise ValueError('Choose a settlement to walk to')
        return {'to': args['to']}
    if verb == 'routine':
        if set(args) != {'follow'} or type(args['follow']) is not bool:
            raise ValueError('Choose whether the founder follows the household routine')
        return {'follow': args['follow']}
    if verb == 'ask_help':
        if args:
            raise ValueError('Asking for help takes no arguments')
        return {}
    if verb in engine_verbs:
        # A verb the engine added after this app was written (for example buying at the carrier): pass plain
        # values through and let the engine accept or refuse them.
        for key, value in args.items():
            if not _ID.fullmatch(str(key)) or not isinstance(value, (str, int, bool)) or (
                    isinstance(value, str) and len(value) > 200):
                raise ValueError('Command arguments must be short plain values')
        return dict(args)
    raise ValueError(f'The engine has no command called {verb}')


class LivingRiseService:
    def __init__(self, store):
        self.store = store
        self.lock = threading.RLock()
        self.games = {}  # save id -> game, most recently used last

    # ------------------------------------------------------------ files

    def game_path(self, key):
        self.store.path(key)  # validates the id
        return self.store.folder / KIND / (key + '.json.gz')

    def _write_game(self, key, game):
        path = self.game_path(key)
        path.parent.mkdir(parents=True, exist_ok=True)
        tmp = path.with_name(path.name + '.tmp')
        _engine().save(game, tmp)
        with open(tmp, 'rb') as stream:
            os.fsync(stream.fileno())
        tmp.replace(path)

    def _record(self, key):
        record = self.store.read(key)
        if record.get('kind') != KIND:
            raise ValueError('This save is not a living Rise game')
        return record

    def _remember(self, key, game):
        self.games.pop(key, None)
        self.games[key] = game
        while len(self.games) > HELD_IN_MEMORY:
            self.games.pop(next(iter(self.games)))

    def _game(self, key, record):
        game = self.games.get(key)
        log = record[KIND]['log']
        if game is not None and len(game['log']) == len(log):
            self._remember(key, game)
            return game
        R = _engine()
        path = self.game_path(key)
        game = None
        if path.exists():
            try:
                game = R.load(path)
            except (OSError, ValueError, EOFError):
                game = None
        if game is None or game['log'] != log[:len(game['log'])]:
            game = R.new_game(copy.deepcopy(record[KIND]['options']))
            done = 0
        else:
            done = len(game['log'])
        for entry in log[done:]:
            receipt = R.command(game, entry['request_id'], entry['verb'], **entry['args'])
            if receipt.get('digest') != entry['digest']:
                raise ValueError('The saved game could not be rebuilt exactly; no change was made')
        if done < len(log):
            self._write_game(key, game)
        self._remember(key, game)
        return game

    # ------------------------------------------------------------ create

    def create(self, data):
        allowed = {'name', 'founder_name', 'household_name', 'settlement_name', 'founder_age', 'founder_sex',
                   'company', 'seed', 'request_id', 'mode'}
        if not isinstance(data, dict) or set(data) - allowed:
            raise ValueError('Use the listed choices for a new game')
        request = _identity(data.get('request_id'))
        name = data.get('name')
        if not isinstance(name, str) or not name.strip() or len(name.strip()) > 100:
            raise ValueError('Name your game with 1 to 100 characters')
        company = data.get('company', 'solo')
        if company not in COMPANIES:
            raise ValueError('Company is solo, sibling or family')
        key = hashlib.sha256(('IRGS-living-rise-create:' + request).encode()).hexdigest()[:32]
        # The engine's own default profile (rise-world-1 in 3.5.9.6; rise-world-2 adds the everyday verbs).
        options = {'company': company,
                   'founder_name': _text(data, 'founder_name', 'You'),
                   'household_name': _text(data, 'household_name', 'your household'),
                   'settlement_name': _text(data, 'settlement_name', 'the clearing'),
                   # Each new game gets its own world unless the player names a seed.
                   'seed': _text(data, 'seed', 'living-rise-' + key, 64)}
        if data.get('founder_age') is not None:
            options['founder_age'] = _whole(data, 'founder_age', 16, 60)
        if data.get('founder_sex') is not None:
            if data['founder_sex'] not in SEXES:
                raise ValueError('Founder is female or male')
            options['founder_sex'] = data['founder_sex']
        signature = digest({'name': name.strip(), 'options': options})
        with self.lock:
            active, trashed = self.store.path(key), self.store.trash_path(key)
            existing = [p for p in (active, trashed) if p.exists()]
            if existing:
                record = self.store.read(key) if existing[0] == active else None
                record = record or json.loads(trashed.read_text(encoding='utf-8'))
                if record.get('creation_request', {}).get('payload_digest') != signature:
                    raise ValueError('This new-game request was already used with different choices')
                return {'id': key, 'name': record['name'], 'revision': record['revision'], 'kind': KIND,
                        'creation_replayed': True, 'status': 'active' if existing[0] == active else 'trashed'}
            game = _engine().new_game(copy.deepcopy(options))
            self._write_game(key, game)
            options['profile'] = game['profile']  # keep the profile the game was started with
            record = {'id': key, 'name': name.strip(), 'revision': 0, 'kind': KIND,
                      KIND: {'profile': game['profile'], 'options': options, 'log': [], 'day': 0},
                      'creation_request': {'id': request, 'payload_digest': signature}}
            self.store.write(record)
            self._remember(key, game)
            return {'id': key, 'name': record['name'], 'revision': 0, 'kind': KIND}

    # ------------------------------------------------------------ commands

    def command(self, data):
        allowed = {'id', 'revision', 'request_id', 'verb', 'args', 'mode'}
        if not isinstance(data, dict) or set(data) - allowed:
            raise ValueError('Send one listed command')
        request = _identity(data.get('request_id'))
        R = _engine()
        verb = data.get('verb')
        if not isinstance(verb, str):
            raise ValueError('Choose a command')
        args = _clean_args(verb, data.get('args') or {}, R.VERBS)
        with self.lock:
            key = data.get('id')
            record = self._record(key)
            game = self._game(key, record)
            prior = game['receipts'].get(request)
            if prior is not None:
                if prior.get('verb') != verb or prior.get('args') != args:
                    raise ValueError('This request was already used for a different command')
                return {'receipt': copy.deepcopy(prior), 'revision': record['revision'], 'replayed': True}
            if type(data.get('revision')) is not int or data['revision'] != record['revision']:
                raise ValueError('This game changed in another tab. Reload before sending a new command.')
            length = len(game['log'])
            receipt = R.command(game, request, verb, **args)
            if len(game['log']) > length:  # the engine played it and kept it in the game's log
                record[KIND]['log'] = copy.deepcopy(game['log'])
                record[KIND]['day'] = game['rw']['region']['day']
                record['revision'] += 1
                self._write_game(key, game)
                with self.store.lock:
                    if not self.store.path(key).exists():
                        raise ValueError('This game was moved to Trash while the command ran; restore it to continue')
                    self.store.write(record)
            return {'receipt': copy.deepcopy(receipt), 'revision': record['revision']}

    # ------------------------------------------------------------ views

    def view(self, key, since_day=None):
        with self.lock:
            record = self._record(key)
            game = self._game(key, record)
            return present(game, record, since_day)


def _money(w, coins):
    import money
    return money.display(coins, w['currency'])


def _amount(material, quantity):
    import materials
    try:
        return materials.display(material, quantity)
    except (KeyError, AssertionError):
        return str(quantity)


def _played_verbs(game):
    """The free-text verbs the engine plays in this game (its data files mark the rest as recorded only)."""
    import freetext
    played = {v for v, d in freetext.data()['verbs'].items() if v != 'note' and d.get('simulated')}
    if _engine().spec(game)['rules'].get('freetext') == 'freetext-2':
        import everyday  # the everyday verbs (gather, build, sow, cook, buy, sell, rest...)
        played -= set(everyday.data()['verbs'])
        played |= {d.get('label', v) for v, d in everyday.data()['verbs'].items()}
    return sorted(played)


def present(game, record, since_day=None):
    """The engine's views, with readable amounts added. Nothing here decides or reveals hidden state."""
    R = _engine()
    home = game['rw']['places'][game['player']['sid']]['world']
    here_world = game['rw']['places'][game['player']['at']]['world']
    house = R.household(game)
    stock_raw = home['stocks']['founder-home']
    house['stock'] = [{'material': m, 'quantity': q,
                       'display': _money(home, q) if m == 'money' else _amount(m, q)}
                      for m, q in sorted(stock_raw.items()) if q]
    house['seed'] = [{'material': m, 'quantity': q, 'display': _amount(m, q)} for m, q in sorted(house['seed'].items())]
    places = {s['id']: s for s in R.map_view(game)['settlements']}
    world_map = R.map_view(game)
    world_map['side_cells'] = game['rw']['region']['side_cells']
    market = R.market(game)
    if market.get('carrier_of'):
        market['carrier_name'] = places.get(market['carrier_of'], {}).get('name', market['carrier_of'])
        market['goods'] = [{'material': m, 'quantity': g['quantity'], 'display': _amount(m, g['quantity']),
                            'price': g['price_each_kg_or_item'],
                            'price_display': _money(here_world, g['price_each_kg_or_item'])}
                           for m, g in market['goods'].items()]
    if hasattr(R, 'carrier_context'):
        context = R.carrier_context(game)
        market['calls'] = None if context is None else {'here': bool(context['here']), 'when': context['when']}
    council = R.council(game)
    council['treasury_display'] = _money(here_world, council['treasury'])
    known = R.what_happened(game, since_day=0 if since_day is None else since_day)
    return {'id': record['id'], 'name': record['name'], 'revision': record['revision'], 'kind': KIND,
            'profile': game['profile'], 'day': house['day'], 'hour': house['hour'],
            'at': game['player']['at'], 'at_name': places.get(game['player']['at'], {}).get('name'),
            'home_name': places.get(game['player']['sid'], {}).get('name'),
            'household': house, 'people': R.people(game), 'map': world_map, 'market': market,
            'council': council, 'known': known[-KNOWN_LIMIT:], 'known_total': len(known),
            'verbs': sorted(R.VERBS), 'freetext_verbs': _played_verbs(game), 'log_length': len(game['log']),
            'last_receipt': copy.deepcopy(game['receipts'].get(game['log'][-1]['request_id'])) if game['log'] else None}
