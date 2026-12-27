#!/usr/bin/env python3
"""
星塵迷宮 - 終端小遊戲

玩法：
- 你是 @
- 蒐集全部 * 星塵就獲勝
- 避開 G 幽靈，被碰到就輸
- 使用 WASD 移動，q 離開
"""

from collections import deque
from dataclasses import dataclass

RAW_MAP = [
    '###########',
    '#@..#....*#',
    '#.#.#.##..#',
    '#.#...#...#',
    '#.###.#.#.#',
    '#...#...#.#',
    '#.#.###.#.#',
    '#.#...#...#',
    '#..##.#.#G#',
    '#*....#..*#',
    '###########',
]

DIRS = {
    'w': (-1, 0),
    'a': (0, -1),
    's': (1, 0),
    'd': (0, 1),
}


@dataclass
class Game:
    board: list
    player: tuple
    ghost: tuple
    stars_left: int
    turns: int = 0

    @classmethod
    def from_map(cls, raw):
        board = [list(row) for row in raw]
        player = ghost = None
        stars = 0
        for r, row in enumerate(board):
            for c, ch in enumerate(row):
                if ch == '@':
                    player = (r, c)
                    board[r][c] = '.'
                elif ch == 'G':
                    ghost = (r, c)
                    board[r][c] = '.'
                elif ch == '*':
                    stars += 1
        return cls(board=board, player=player, ghost=ghost, stars_left=stars)

    def draw(self):
        print('\n' + '=' * 28)
        print('        星 塵 迷 宮')
        print('=' * 28)
        print(f'回合：{self.turns}   剩餘星塵：{self.stars_left}')
        print('操作：WASD 移動，q 離開')
        print('-' * 28)
        for r, row in enumerate(self.board):
            line = ''
            for c, ch in enumerate(row):
                if (r, c) == self.player:
                    line += '@'
                elif (r, c) == self.ghost:
                    line += 'G'
                else:
                    line += ch
            print(line)
        print('-' * 28)

    def step_player(self, move):
        dr, dc = DIRS[move]
        nr = self.player[0] + dr
        nc = self.player[1] + dc
        target = self.board[nr][nc]
        if target == '#':
            print('你撞上牆了。')
            return
        self.player = (nr, nc)
        if self.player_caught():
            return
        if target == '*':
            self.stars_left -= 1
            self.board[nr][nc] = '.'
            print('你撿到一顆星塵！')

    def distances_from(self, origin):
        distances = {origin: 0}
        queue = deque([origin])
        while queue:
            r, c = queue.popleft()
            for dr, dc in DIRS.values():
                cell = (r + dr, c + dc)
                if self.board[cell[0]][cell[1]] != '#' and cell not in distances:
                    distances[cell] = distances[(r, c)] + 1
                    queue.append(cell)
        return distances

    def step_ghost(self):
        distances = self.distances_from(self.player)
        gr, gc = self.ghost
        candidates = []
        for dr, dc in DIRS.values():
            cell = (gr + dr, gc + dc)
            if cell in distances:
                candidates.append((distances[cell], cell))
        if candidates:
            self.ghost = min(candidates)[1]

    def player_caught(self):
        return self.player == self.ghost

    def play_turn(self, move):
        self.step_player(move)
        self.turns += 1
        if self.player_caught():
            return 'walked_into_ghost'
        if self.stars_left == 0:
            return 'won'
        self.step_ghost()
        if self.player_caught():
            return 'caught'
        return None


RESULT_MESSAGES = {
    'walked_into_ghost': '你一頭撞上幽靈——你輸了。',
    'caught': '幽靈在你身後現身——你輸了。',
    'won': '你蒐集了全部星塵，宇宙為你鼓掌。你贏了！',
}


def play(game):
    while True:
        game.draw()

        move = input('你的移動 > ').strip().lower()
        if move == 'q':
            print('你選擇離開迷宮。')
            return False
        if move not in DIRS:
            print('請輸入 w / a / s / d / q')
            continue

        result = game.play_turn(move)
        if result:
            game.draw()
            print(RESULT_MESSAGES[result])
            return True


def wants_replay():
    while True:
        answer = input('要再玩一次嗎？(y/n) > ').strip().lower()
        if answer == 'y':
            return True
        if answer in ('n', 'q'):
            print('你離開了迷宮。')
            return False
        print('請輸入 y 或 n')


def main():
    print('歡迎來到《星塵迷宮》！')
    print('目標：在幽靈追上你之前，撿完全部星塵。')
    try:
        while play(Game.from_map(RAW_MAP)) and wants_replay():
            continue
    except (KeyboardInterrupt, EOFError):
        print('\n你離開了迷宮。')


if __name__ == '__main__':
    main()
