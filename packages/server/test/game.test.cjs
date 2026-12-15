const assert = require('node:assert/strict');
const { test } = require('node:test');
const { GameRoom } = require('../dist/GameRoom');
const { GameManager } = require('../dist/GameManager');
const { GAME_CONFIG } = require('@lottery/shared');

const operators = ['+', '+', '+'];
const targets = [4, 5, 6, 7, 8, 9];

test('unsafe powers cannot score through concatenation', (t) => {
  const { room, human } = setUpRoom(t);
  room.winningNumbers = [1, 2, 3, 4, 5, 6];
  room.currentOperators = ['^', '^', '★'];
  [6, 6, 6, 2].forEach((v, i) => { human.cards[i].value = v; });
  room.handleBuzz(human.id);
  const result = room.handleSubmit(human.id, {
    cardIds: human.cards.slice(0, 4).map(c => c.id), operators: room.currentOperators,
  });
  assert.equal(result.matched, false);
  assert.deepEqual(human.completedNumbers, []);
});

test('no reachable target triggers a bounded redeal without losing progress', (t) => {
  const room = new GameRoom('human');
  t.after(() => room.destroy());
  const players = [room.addPlayer('socket', 'human', 'Player'), room.addAiPlayer()];
  room.winningNumbers = [2, 7, 13, 21, 33, 45];
  for (const player of players) {
    player.cards.forEach(c => { c.value = 1; });
    player.completedNumbers = room.winningNumbers.slice(0, 5);
  }
  const dice = room.drawOperators();
  for (const player of players) {
    assert.equal(player.cards.length, 8);
    assert.deepEqual(player.completedNumbers, [2, 7, 13, 21, 33]);
    assert.equal(room.findSolutions(player, dice, 1).length, 1);
  }
});

function setUpRoom(t, difficulty = 'easy') {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: 1_000 });
  const room = new GameRoom('human', difficulty);
  t.after(() => room.destroy());
  t.mock.method(room, 'generateWinningNumbers', () => targets);
  t.mock.method(room, 'drawOperators', () => [...operators]);
  const human = room.addPlayer('socket', 'human', 'Player');
  const bot = room.addAiPlayer();
  room.startGame();
  return { room, human, bot };
}

function makeSubmission(player, number) {
  const cards = player.cards.slice(0, 4);
  [1, 1, 1, number - 3].forEach((value, index) => { cards[index].value = value; });
  return { cardIds: cards.map((card) => card.id), operators };
}

function submit(room, player, number) {
  room.handleBuzz(player.id);
  return room.handleSubmit(player.id, makeSubmission(player, number));
}

for (const winnerType of ['human', 'bot']) {
  test(`${winnerType} wins once on a sixth personal match after both score`, (t) => {
    const { room, human, bot } = setUpRoom(t);
    const winner = winnerType === 'human' ? human : bot;
    const wins = [];
    room.on((event) => { if (event.type === 'game_over') wins.push(event.winnerId); });

    for (const [index, target] of targets.entries()) {
      assert.equal(submit(room, winner, target).matched, true);
      if (index < 3) {
        const opponent = winner === human ? bot : human;
        assert.equal(submit(room, opponent, target).matched, true);
      }
    }

    assert.equal(room.toSnapshot().phase, 'GAME_OVER');
    assert.deepEqual(wins, [winner.id]);
    assert.equal(submit(room, winner, 9).ok, false);
    assert.deepEqual(wins, [winner.id]);
    room.startGame();
    assert.equal(room.toSnapshot().winner, null);
    assert.equal(room.toSnapshot().phase, 'ROLLING');
    assert.deepEqual(human.completedNumbers, []);
    assert.deepEqual(bot.completedNumbers, []);
  });
}

test('bad dice and replaced cards are rejected and a duplicate number never scores twice', (t) => {
  const { room, human } = setUpRoom(t);
  human.cards.forEach(card => { card.value = 1; });
  room.handleBuzz(human.id);
  const stale = makeSubmission(human, 4);
  assert.equal(room.handleSubmit(human.id, { ...stale, operators: ['+', '+', '-'] }).ok, false);
  assert.equal(room.handleUseItem(human.id, stale.cardIds[0]), true);
  assert.equal(room.handleSubmit(human.id, stale).ok, false);
  assert.equal(submit(room, human, 4).matched, true);
  assert.equal(submit(room, human, 4).matched, false);
  assert.deepEqual(human.completedNumbers, [4]);
});

test('three solvable exchanges per roll, reset after 60s; input still lasts 30s', (t) => {
  const { room, human } = setUpRoom(t);
  human.cards.forEach(card => { card.value = 1; });
  room.clearTimers();
  t.mock.method(Math, 'random', () => 0.99);
  room.rollDice();
  assert.equal(room.toSnapshot().roundTimerEnd - Date.now(), 60000);
  for (let i = 0; i < 3; i++) {
    const old = human.cards[i];
    assert.equal(room.handleUseItem(human.id, old.id), true);
    assert.notEqual(human.cards[i].value, old.value);
    assert.equal(room.handleUseItem(human.id, old.id), false);
    assert.equal(room.findSolutions(human, operators, 1).length, 1);
  }
  assert.equal(room.handleUseItem(human.id, human.cards[3].id), false);
  t.mock.timers.tick(59999);
  assert.equal(human.itemUsesThisRound, 3);
  t.mock.timers.tick(1);
  assert.equal(human.itemUsesThisRound, 0);
  room.handleBuzz(human.id);
  assert.equal(room.toSnapshot().buzzTimerEnd - Date.now(), 30000);
});

test('the only card that can reach the last target cannot be exchanged for a dead hand', (t) => {
  const { room, human } = setUpRoom(t);
  human.completedNumbers = targets.slice(1);
  human.cards.forEach((card, i) => { card.value = i < 4 ? 1 : 6; });
  const first = human.cards[0];
  assert.equal(room.handleUseItem(human.id, first.id), false);
  assert.equal(human.cards[0], first);
  assert.equal(human.itemUsesThisRound, 0);
  assert.equal(room.handleUseItem(human.id, human.cards[7].id), true);
});

test('leaving destroys the solo room and allows a different difficulty immediately', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: 1000 });
  t.mock.method(GameRoom.prototype, 'drawOperators', () => [...operators]);
  const manager = new GameManager({ to: () => ({ emit() {} }) });
  const socket = { id: 's', join() {}, leave() {} };
  const old = manager.createRoom(socket, 'Player');
  manager.leaveRoom(socket);
  assert.equal(manager.rooms.has(old.roomId), false);
  assert.equal(manager.resumeRoom(socket, old.resumeToken).ok, false);
  const next = manager.createRoom(socket, 'Player', 'hard');
  assert.equal(manager.rooms.get(next.roomId).difficulty, 'hard');
  manager.leaveRoom(socket);
});

test('a timed-out player cannot buzz again before AI gets its turn', (t) => {
  const { room, human, bot } = setUpRoom(t, 'hard');
  room.aiWillAttempt = true;
  t.mock.method(Math, 'random', () => 0);
  bot.cards.forEach((card) => { card.value = 1; });
  room.handleBuzz(human.id);
  t.mock.timers.tick(GAME_CONFIG.BUZZ_TIMEOUT_MS);
  assert.equal(human.canBuzz, false);
  room.handleBuzz(human.id);
  assert.equal(room.toSnapshot().buzzedPlayerId, null);
  t.mock.timers.tick(7_000);
  assert.equal(room.toSnapshot().buzzedPlayerId, bot.id);
  t.mock.timers.tick(600);
  assert.deepEqual(bot.completedNumbers, [4]);
  assert.equal(human.canBuzz, true);
});

test('time-out advances the dice when AI has no eligible answer', (t) => {
  const { room, human, bot } = setUpRoom(t);
  room.aiWillAttempt = true;
  t.mock.method(Math, 'random', () => 0);
  bot.cards.forEach((card) => { card.value = 6; });
  const oldDeadline = room.toSnapshot().roundTimerEnd;
  room.handleBuzz(human.id);
  t.mock.timers.tick(GAME_CONFIG.BUZZ_TIMEOUT_MS);
  assert.ok(room.toSnapshot().roundTimerEnd > oldDeadline);
  assert.equal(human.canBuzz, true);
});

for (const [difficulty, minDelay, maxDelay, chance, errorRate, submitDelay] of [
  ['easy', 18000, 28000, 0.5, 0.2, 1500],
  ['normal', 12000, 20000, 0.75, 0.1, 1000],
  ['hard', 7000, 13000, 0.95, 0.03, 600],
]) {
  test(`${difficulty}: AI timing, pass, legal mistake and immediate buzzer release`, (t) => {
    const { room, human, bot } = setUpRoom(t, difficulty);
    bot.cards.forEach((card, i) => { card.value = i < 4 ? 1 : 6; });
    const results = [];
    room.on(event => { if (event.type === 'submit_result') results.push(event.payload); });
    t.mock.method(Math, 'random', () => chance);
    room.rollDice();
    t.mock.timers.tick(maxDelay + 1);
    assert.equal(room.toSnapshot().phase, 'ROLLING');
    assert.equal(results.length, 0);

    Math.random.mock.mockImplementation(() => 0);
    room.rollDice();
    t.mock.timers.tick(minDelay - 1);
    assert.equal(room.toSnapshot().phase, 'ROLLING');
    t.mock.timers.tick(1);
    assert.equal(room.toSnapshot().buzzedPlayerId, bot.id);
    t.mock.timers.tick(submitDelay);
    assert.equal(results[0].success, false);
    assert.ok(results[0].result > 9);
    assert.equal(bot.canBuzz, false);
    assert.equal(room.toSnapshot().phase, 'ROLLING');
    room.handleBuzz(human.id);
    assert.equal(room.toSnapshot().buzzedPlayerId, human.id);

    let draws = [chance - 0.001, 0.999999, errorRate];
    Math.random.mock.mockImplementation(() => draws.shift() ?? 0);
    room.forceRerollDice();
    t.mock.timers.tick(maxDelay - 1);
    assert.equal(room.toSnapshot().phase, 'ROLLING');
    t.mock.timers.tick(1);
    assert.equal(room.toSnapshot().buzzedPlayerId, bot.id);
    t.mock.timers.tick(submitDelay);
    assert.equal(results[1].success, true);
  });

  test(`${difficulty}: both hands can score on every offered final-round roll`, (t) => {
    const room = new GameRoom('human', difficulty);
    t.after(() => room.destroy());
    const human = room.addPlayer('socket', 'human', 'Player');
    const bot = room.addAiPlayer();
    room.winningNumbers = [5, 12, 21, 32, 41, 45];
    human.completedNumbers = room.winningNumbers.slice(0, 5);
    bot.completedNumbers = room.winningNumbers.slice(1);
    [1, 1, 2, 2, 3, 4, 5, 6].forEach((value, i) => { human.cards[i].value = value; });
    [1, 1, 1, 2, 2, 2, 3, 4].forEach((value, i) => { bot.cards[i].value = value; });
    let options;
    t.mock.method(room, 'pickRandom', pool => { options = pool; return pool[0]; });
    room.drawOperators();
    assert.ok(options?.length);
    for (const { operators } of options) {
      for (const player of [human, bot]) assert.equal(room.findSolutions(player, operators, 1).length, 1);
    }
  });
}

test('a new socket restores the original player and expired sessions cannot be resumed', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: 1_000 });
  t.mock.method(GameRoom.prototype, 'generateWinningNumbers', () => targets);
  t.mock.method(GameRoom.prototype, 'drawOperators', () => [...operators]);
  let latest;
  const manager = new GameManager({ to: () => ({
    emit: (type, value) => { if (type === 'room:state') latest = structuredClone(value); },
  }) });
  const socket = (id) => ({ id, join: () => {} });
  const { playerId, roomId, resumeToken } = manager.createRoom(socket('old'), 'Player');
  manager.handleBuzz('old');
  const buzzerDeadline = latest.buzzTimerEnd;
  const cardIds = latest.players[0].cards.map((card) => card.id);
  manager.handleDisconnect('old');
  t.mock.timers.tick(1_000);
  assert.equal(manager.resumeRoom(socket('new'), resumeToken).ok, true);
  assert.equal(latest.id, roomId);
  assert.equal(latest.buzzedPlayerId, playerId);
  assert.equal(latest.buzzTimerEnd, buzzerDeadline);
  assert.deepEqual(latest.players[0].cards.map((card) => card.id), cardIds);
  assert.equal(latest.players[0].isConnected, true);
  assert.equal(manager.resumeRoom(socket('other'), resumeToken).ok, false);
  manager.handleDisconnect('new');
  t.mock.timers.tick(GAME_CONFIG.RECONNECT_GRACE_MS);
  assert.equal(manager.resumeRoom(socket('late'), resumeToken).ok, false);
  assert.equal(manager.joinRoom(socket('late'), roomId, 'Player').ok, false);
});
