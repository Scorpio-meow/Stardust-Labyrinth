export const DIRECTIONS = {
    up: { dx: 0, dy: -1, label: '上' },
    left: { dx: -1, dy: 0, label: '左' },
    down: { dx: 0, dy: 1, label: '下' },
    right: { dx: 1, dy: 0, label: '右' }
};

export const DIRECTION_NAMES = Object.keys(DIRECTIONS);

export const ACTIONS = [...DIRECTION_NAMES, 'wait'];

export const HOLD_STEP_MS = 130;

export const PLAYER = { name: '你', trait: '綠色圓球，撿完星塵就過關' };

export const GHOST_KINDS = {
    chaser: { name: '追獵者', trait: '永遠走最短路徑追你' },
    interceptor: { name: '攔截者', trait: '預判你前方 4 格，繞去堵你' },
    patroller: { name: '巡邏者', trait: '沿固定路線巡邏，直線上看到你才追' }
};

export const ITEM_KINDS = {
    freeze: { name: '凝霜', trait: '幽靈全部凍住，可以直接穿過' },
    dispel: { name: '驅散', trait: '幽靈會逃跑，碰到就把它趕走' }
};

export const RULES = {
    interceptSteps: 4,
    interceptCloseRange: 2,
    patrolSight: 5,
    patrolAlertTurns: 3,
    fleeRest: 2,
    awayTurns: 8,
    returnClearance: 3
};

export const SCORING = {
    star: 100,
    dispelled: 200,
    clear: 500,
    turnSaved: 10
};
