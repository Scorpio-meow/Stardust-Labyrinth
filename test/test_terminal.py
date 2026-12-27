import contextlib
import importlib.util
import io
import sys
import unittest
from collections import deque
from pathlib import Path
from unittest import mock

GAME_PATH = Path(__file__).resolve().parent.parent / 'Stardust Labyrinth.py'


def load_game_module():
    spec = importlib.util.spec_from_file_location('stardust_terminal', GAME_PATH)
    module = importlib.util.module_from_spec(spec)
    sys.modules[spec.name] = module
    spec.loader.exec_module(module)
    return module


terminal = load_game_module()


def quiet(func, *args):
    with contextlib.redirect_stdout(io.StringIO()):
        return func(*args)


def floor_cells(game):
    return [
        (r, c)
        for r, row in enumerate(game.board)
        for c, ch in enumerate(row)
        if ch != '#'
    ]


def star_cells(game):
    return frozenset(
        (r, c)
        for r, row in enumerate(game.board)
        for c, ch in enumerate(row)
        if ch == '*'
    )


def successor(player, ghost, stars, move):
    game = terminal.Game.from_map(terminal.RAW_MAP)
    game.board = [
        ['*' if (r, c) in stars else ('#' if ch == '#' else '.') for c, ch in enumerate(row)]
        for r, row in enumerate(game.board)
    ]
    game.player = player
    game.ghost = ghost
    game.stars_left = len(stars)
    result = game.play_turn(move)
    return result, (game.player, game.ghost, star_cells(game))


def explore_map():
    game = terminal.Game.from_map(terminal.RAW_MAP)
    start = (game.player, game.ghost, star_cells(game))
    depth = {start: 0}
    parents = {}
    winning = set()
    fastest = None
    queue = deque([start])
    while queue:
        state = queue.popleft()
        for move in terminal.DIRS:
            result, following = successor(*state, move)
            if result == 'won':
                winning.add(state)
                if fastest is None:
                    fastest = depth[state] + 1
            elif result is None:
                parents.setdefault(following, set()).add(state)
                if following not in depth:
                    depth[following] = depth[state] + 1
                    queue.append(following)
    queue = deque(winning)
    while queue:
        for parent in parents.get(queue.popleft(), ()):
            if parent not in winning:
                winning.add(parent)
                queue.append(parent)
    return fastest, len(depth), len(winning)


class CollisionTests(unittest.TestCase):
    def test_walking_into_ghost_loses_immediately(self):
        game = terminal.Game.from_map(['#####', '#@G*#', '#####'])
        self.assertEqual(quiet(game.play_turn, 'd'), 'walked_into_ghost')
        self.assertEqual(game.ghost, (1, 2))

    def test_star_under_ghost_is_not_collected(self):
        game = terminal.Game.from_map(['#####', '#@*.#', '#####'])
        game.ghost = (1, 2)
        self.assertEqual(quiet(game.play_turn, 'd'), 'walked_into_ghost')
        self.assertEqual(game.stars_left, 1)

    def test_ghost_reaching_player_loses(self):
        game = terminal.Game.from_map(['######', '#@.G*#', '######'])
        self.assertEqual(quiet(game.play_turn, 'd'), 'caught')

    def test_last_star_wins_before_ghost_moves(self):
        game = terminal.Game.from_map(['#####', '#@*G#', '#####'])
        self.assertEqual(quiet(game.play_turn, 'd'), 'won')


class GhostTests(unittest.TestCase):
    def test_every_step_shortens_the_real_path(self):
        base = terminal.Game.from_map(terminal.RAW_MAP)
        cells = floor_cells(base)
        checked = 0
        for player in cells:
            base.player = player
            distances = base.distances_from(player)
            for ghost in cells:
                if ghost == player or ghost not in distances:
                    continue
                base.ghost = ghost
                base.step_ghost()
                self.assertEqual(distances[base.ghost], distances[ghost] - 1)
                checked += 1
        self.assertGreater(checked, 0)

    def test_ghost_reaches_idle_player_from_start(self):
        game = terminal.Game.from_map(terminal.RAW_MAP)
        steps = game.distances_from(game.player)[game.ghost]
        for _ in range(steps):
            self.assertFalse(game.player_caught())
            game.step_ghost()
        self.assertTrue(game.player_caught())

    def test_unreachable_ghost_stays_put(self):
        game = terminal.Game.from_map(['#######', '#@*#.G#', '#######'])
        game.step_ghost()
        self.assertEqual(game.ghost, (1, 5))


class SolvabilityTests(unittest.TestCase):
    def test_map_can_be_finished(self):
        fastest, reachable, winnable = quiet(explore_map)
        print(f'\n目前地圖：最快 {fastest} 步通關，{winnable} / {reachable} 個可到達局面仍可通關')
        self.assertIsNotNone(fastest)


class ExitTests(unittest.TestCase):
    def run_main(self, effect):
        output = io.StringIO()
        with mock.patch('builtins.input', side_effect=effect), contextlib.redirect_stdout(output):
            terminal.main()
        return output.getvalue()

    def test_ctrl_c_exits_cleanly(self):
        self.assertIn('你離開了迷宮。', self.run_main(KeyboardInterrupt))

    def test_end_of_input_exits_cleanly(self):
        self.assertIn('你離開了迷宮。', self.run_main(EOFError))

    def test_quit_and_invalid_input(self):
        output = self.run_main(['x', '', 'q'])
        self.assertEqual(output.count('請輸入 w / a / s / d / q'), 2)
        self.assertEqual(output.count('回合：0'), 3)
        self.assertIn('你選擇離開迷宮。', output)


class ReplayTests(unittest.TestCase):
    TINY_MAP = ['#####', '#@*G#', '#####']
    LOSING_MAP = ['######', '#@G.*#', '######']

    def run_main(self, raw_map, keys):
        output = io.StringIO()
        with mock.patch.object(terminal, 'RAW_MAP', raw_map), \
                mock.patch('builtins.input', side_effect=keys) as prompt, \
                contextlib.redirect_stdout(output):
            terminal.main()
        return output.getvalue(), prompt

    def test_replay_starts_from_the_original_map(self):
        output, prompt = self.run_main(self.TINY_MAP, ['d', 'y', 'd', 'n'])
        self.assertEqual(output.count('你贏了！'), 2)
        self.assertEqual(output.count('回合：0   剩餘星塵：1'), 2)
        self.assertEqual(output.count('歡迎來到'), 1)
        self.assertEqual(prompt.call_count, 4)

    def test_losing_also_offers_a_replay(self):
        output, _ = self.run_main(self.LOSING_MAP, ['d', 'y', 'd', 'n'])
        self.assertEqual(output.count('你輸了。'), 2)

    def test_unclear_answer_is_asked_again(self):
        output, prompt = self.run_main(self.TINY_MAP, ['d', '', 'maybe', ' N '])
        self.assertEqual(output.count('請輸入 y 或 n'), 2)
        self.assertEqual(prompt.call_count, 4)
        self.assertIn('你離開了迷宮。', output)

    def test_quitting_mid_game_skips_the_question(self):
        output, prompt = self.run_main(self.TINY_MAP, ['q'])
        self.assertEqual(prompt.call_count, 1)
        self.assertIn('你選擇離開迷宮。', output)

    def test_end_of_input_at_the_question_exits_cleanly(self):
        output, _ = self.run_main(self.TINY_MAP, ['d', EOFError])
        self.assertIn('你離開了迷宮。', output)


if __name__ == '__main__':
    unittest.main()
