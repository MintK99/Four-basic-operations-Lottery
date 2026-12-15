import { v4 as uuidv4 } from 'uuid';
import {
  Card,
  CardValue,
  GameDifficulty,
  GamePhase,
  GameRoomState,
  Operator,
  PlayerSnapshot,
  FormulaSubmission,
  SubmitResultPayload,
  SubmitResponse,
  GAME_CONFIG,
} from '@lottery/shared';
import { evaluate } from '@lottery/shared';

export interface Player {
  id: string;
  name: string;
  cards: Card[];
  completedNumbers: number[];
  canBuzz: boolean;
  itemUsesThisRound: number;
  isConnected: boolean;
  isBot: boolean;
  socketId: string;
}

export type GameRoomEvent =
  | { type: 'dice_rolled'; operators: Operator[]; roundTimerEnd: number }
  | { type: 'buzz_granted'; playerId: string; playerName: string; buzzTimerEnd: number }
  | { type: 'submit_result'; payload: SubmitResultPayload }
  | { type: 'dice_reset'; reason: 'timeout' | 'success' | 'fail' }
  | { type: 'game_over'; winnerId: string; winnerName: string }
  | { type: 'state_changed' };

export type EventListener = (event: GameRoomEvent) => void;

interface OperatorCandidateScore {
  operators: [Operator, Operator, Operator];
  score: number;
  playerCount: number;
}

type CardOrder = [Card, Card, Card, Card];
type CardValues = [number, number, number, number];

interface AiProfile {
  minBuzzDelayMs: number;
  maxBuzzDelayMs: number;
  attemptChance: number;
  mistakeChance: number;
  minSubmitDelayMs: number;
  maxSubmitDelayMs: number;
}

const AI_PROFILES: Record<GameDifficulty, AiProfile> = {
  easy: {
    minBuzzDelayMs: 18_000,
    maxBuzzDelayMs: 28_000,
    attemptChance: 0.50,
    mistakeChance: 0.20,
    minSubmitDelayMs: 1_500,
    maxSubmitDelayMs: 2_800,
  },
  normal: {
    minBuzzDelayMs: 12_000,
    maxBuzzDelayMs: 20_000,
    attemptChance: 0.75,
    mistakeChance: 0.10,
    minSubmitDelayMs: 1_000,
    maxSubmitDelayMs: 2_000,
  },
  hard: {
    minBuzzDelayMs: 7_000,
    maxBuzzDelayMs: 13_000,
    attemptChance: 0.95,
    mistakeChance: 0.03,
    minSubmitDelayMs: 600,
    maxSubmitDelayMs: 1_400,
  },
};

const AI_NAMES: Record<GameDifficulty, string> = {
  easy: 'AI 루키',
  normal: 'AI 챌린저',
  hard: 'AI 마스터',
};

export class GameRoom {
  readonly id: string;
  readonly hostId: string;
  readonly difficulty: GameDifficulty;
  private phase: GamePhase = 'LOBBY';
  private winningNumbers: number[] = [];
  private currentOperators: Operator[] | null = null;
  private players: Map<string, Player> = new Map();
  private buzzedPlayerId: string | null = null;
  private buzzTimerEnd: number | null = null;
  private roundTimerEnd: number | null = null;
  private winner: string | null = null;

  private buzzTimer: ReturnType<typeof setTimeout> | null = null;
  private roundTimer: ReturnType<typeof setTimeout> | null = null;
  private aiBuzzTimer: ReturnType<typeof setTimeout> | null = null;
  private aiSubmitTimer: ReturnType<typeof setTimeout> | null = null;
  private aiWillAttempt = false;
  private listeners: EventListener[] = [];

  constructor(hostId: string, difficulty: GameDifficulty = 'easy') {
    this.id = uuidv4().slice(0, 6).toUpperCase();
    this.hostId = hostId;
    this.difficulty = difficulty;
  }

  on(listener: EventListener): () => void {
    this.listeners.push(listener);
    return () => {
      this.listeners = this.listeners.filter((l) => l !== listener);
    };
  }

  private emit(event: GameRoomEvent): void {
    for (const listener of this.listeners) listener(event);
  }

  addPlayer(socketId: string, playerId: string, name: string): Player {
    const player: Player = {
      id: playerId,
      name,
      cards: this.dealCards(GAME_CONFIG.CARDS_PER_PLAYER),
      completedNumbers: [],
      canBuzz: true,
      itemUsesThisRound: 0,
      isConnected: true,
      isBot: false,
      socketId,
    };
    this.players.set(playerId, player);
    this.emit({ type: 'state_changed' });
    return player;
  }

  addAiPlayer(): Player {
    const player: Player = {
      id: `AI-${uuidv4()}`,
      name: AI_NAMES[this.difficulty],
      cards: this.dealCards(GAME_CONFIG.CARDS_PER_PLAYER),
      completedNumbers: [],
      canBuzz: true,
      itemUsesThisRound: 0,
      isConnected: true,
      isBot: true,
      socketId: '',
    };
    this.players.set(player.id, player);
    this.emit({ type: 'state_changed' });
    return player;
  }

  removePlayer(playerId: string): void {
    const player = this.players.get(playerId);
    if (player && !player.isBot) {
      player.isConnected = false;
      this.emit({ type: 'state_changed' });
    }
  }

  reconnectPlayer(playerId: string, socketId: string): void {
    const player = this.players.get(playerId);
    if (player && !player.isBot) {
      player.socketId = socketId;
      player.isConnected = true;
      if (!this.aiBuzzTimer) this.scheduleAiAttempt();
      this.emit({ type: 'state_changed' });
    }
  }

  getPlayer(playerId: string): Player | undefined {
    return this.players.get(playerId);
  }

  getConnectedPlayerCount(): number {
    return [...this.players.values()].filter((player) => player.isConnected).length;
  }

  isEmpty(): boolean {
    return ![...this.players.values()].some((player) => !player.isBot && player.isConnected);
  }

  startGame(): void {
    if (this.phase !== 'LOBBY' && this.phase !== 'GAME_OVER') return;

    this.clearTimers();
    this.winningNumbers = this.generateWinningNumbers();
    this.currentOperators = null;
    this.buzzedPlayerId = null;
    this.buzzTimerEnd = null;
    this.roundTimerEnd = null;
    this.winner = null;
    this.phase = 'ROLLING';

    for (const player of this.players.values()) {
      player.cards = this.dealCards(GAME_CONFIG.CARDS_PER_PLAYER);
      player.completedNumbers = [];
      player.canBuzz = true;
      player.itemUsesThisRound = 0;
    }

    this.emit({ type: 'state_changed' });
    this.rollDice();
  }

  rollDice(): void {
    if (this.phase !== 'ROLLING') return;

    this.currentOperators = this.drawOperators();
    this.aiWillAttempt = Math.random() < AI_PROFILES[this.difficulty].attemptChance;
    this.buzzedPlayerId = null;
    this.buzzTimerEnd = null;

    for (const player of this.players.values()) {
      player.canBuzz = true;
      player.itemUsesThisRound = 0;
    }

    const roundTimerEnd = Date.now() + GAME_CONFIG.ROUND_TIMEOUT_MS;
    this.roundTimerEnd = roundTimerEnd;

    this.clearTimers();
    this.roundTimer = setTimeout(() => this.onRoundTimeout(), GAME_CONFIG.ROUND_TIMEOUT_MS);

    this.emit({ type: 'dice_rolled', operators: this.currentOperators, roundTimerEnd });
    this.emit({ type: 'state_changed' });
    this.scheduleAiAttempt();
  }

  handleBuzz(playerId: string): void {
    if (this.phase !== 'ROLLING' || this.buzzedPlayerId !== null) return;

    const player = this.players.get(playerId);
    if (!player?.isConnected || !player.canBuzz || !this.currentOperators) return;
    if (this.roundTimerEnd === null || Date.now() >= this.roundTimerEnd) return;

    this.phase = 'BUZZED';
    this.buzzedPlayerId = playerId;

    const buzzTimerEnd = Date.now() + GAME_CONFIG.BUZZ_TIMEOUT_MS;
    this.buzzTimerEnd = buzzTimerEnd;

    this.clearTimers();
    this.buzzTimer = setTimeout(() => this.releaseBuzzer('timeout'), GAME_CONFIG.BUZZ_TIMEOUT_MS);

    this.emit({ type: 'buzz_granted', playerId, playerName: player.name, buzzTimerEnd });
    this.emit({ type: 'state_changed' });
  }

  handleSubmit(playerId: string, submission: FormulaSubmission): SubmitResponse {
    const player = this.players.get(playerId);

    if (!player?.isConnected || this.phase !== 'BUZZED' || this.buzzedPlayerId !== playerId ||
        this.buzzTimerEnd === null || Date.now() >= this.buzzTimerEnd) {
      return { ok: false, message: '수식을 제출할 수 있는 시간이 아닙니다.' };
    }

    if (!Array.isArray(submission?.operators) || !this.operatorsMatchCurrentDice(submission.operators)) {
      return { ok: false, message: '현재 주사위의 연산자 3개를 사용해 주세요.' };
    }

    const { cardIds, operators } = submission;
    if (!Array.isArray(cardIds) || cardIds.length !== GAME_CONFIG.CARDS_IN_FORMULA ||
        new Set(cardIds).size !== GAME_CONFIG.CARDS_IN_FORMULA) {
      return { ok: false, message: '서로 다른 카드 4장을 골라 주세요.' };
    }

    const cardMap = new Map(player.cards.map((card) => [card.id, card]));
    const usedCards = cardIds.map((id) => cardMap.get(id)).filter((card): card is Card => card !== undefined);

    if (usedCards.length !== GAME_CONFIG.CARDS_IN_FORMULA) {
      return { ok: false, message: '교체된 카드가 있습니다. 현재 카드로 다시 골라 주세요.' };
    }

    const cardValues = usedCards.map((card) => card.value) as [number, number, number, number];
    const evalResult = evaluate(cardValues, operators);
    const formula = evalResult.formula;
    const result = evalResult.value;

    const matchedNumber = result !== null && this.getRemainingNumbers(player).has(result) ? result : undefined;
    const success = matchedNumber !== undefined;
    const payload: SubmitResultPayload = {
      playerId,
      playerName: player.name,
      formula,
      result,
      success,
      matchedNumber,
    };
    const response: SubmitResponse = { ok: true, result: result ?? undefined, matched: success };

    if (success && matchedNumber !== undefined) {
      player.completedNumbers.push(matchedNumber);

      const usedCardIdSet = new Set(cardIds);
      player.cards = player.cards.filter((card) => !usedCardIdSet.has(card.id));
      player.cards.push(...this.dealCards(GAME_CONFIG.CARDS_REPLACED_ON_SUCCESS));

      this.clearTimers();

      if (player.completedNumbers.length >= GAME_CONFIG.WINNING_NUMBER_COUNT) {
        this.phase = 'GAME_OVER';
        this.buzzedPlayerId = null;
        this.buzzTimerEnd = null;
        this.roundTimerEnd = null;
        this.winner = playerId;
        this.emit({ type: 'submit_result', payload });
        this.emit({ type: 'game_over', winnerId: playerId, winnerName: player.name });
        this.emit({ type: 'state_changed' });
        return response;
      }

      this.phase = 'ROLLING';
      this.buzzedPlayerId = null;
      this.buzzTimerEnd = null;
      this.emit({ type: 'submit_result', payload });
      this.emit({ type: 'dice_reset', reason: 'success' });
      this.emit({ type: 'state_changed' });
      this.rollDice();
    } else {
      this.emit({ type: 'submit_result', payload });
      if (player.isBot) this.releaseBuzzer('fail');
      else this.emit({ type: 'state_changed' });
    }

    return response;
  }

  forceRerollDice(): void {
    if (this.phase === 'LOBBY' || this.phase === 'GAME_OVER') return;
    this.clearTimers();
    this.buzzedPlayerId = null;
    this.buzzTimerEnd = null;
    this.phase = 'ROLLING';
    this.rollDice();
  }

  forceRedrawNumbers(): void {
    if (this.phase === 'LOBBY' || this.phase === 'GAME_OVER') return;
    this.clearTimers();
    this.winningNumbers = this.generateWinningNumbers();
    for (const player of this.players.values()) {
      player.completedNumbers = [];
    }
    this.phase = 'ROLLING';
    this.rollDice();
  }

  handleUseItem(playerId: string, cardId: string): boolean {
    const player = this.players.get(playerId);
    if (!player?.isConnected || player.isBot || !this.currentOperators ||
        (this.phase !== 'ROLLING' && this.phase !== 'BUZZED')) return false;
    if (player.itemUsesThisRound >= GAME_CONFIG.ITEM_USES_PER_ROUND) return false;

    const cardIndex = player.cards.findIndex((card) => card.id === cardId);
    if (cardIndex === -1) return false;

    // Do not strand the player or charge an exchange for an unchanged card.
    const original = player.cards[cardIndex];
    const values: CardValue[] = [];
    for (let value = 1; value <= GAME_CONFIG.CARD_VALUE_MAX; value++) {
      if (value !== original.value) values.push(value as CardValue);
    }
    const nextCards = player.cards.slice();
    while (values.length) {
      const [value] = values.splice(this.randomBetween(0, values.length - 1), 1);
      nextCards[cardIndex] = { id: uuidv4(), value };
      if (!this.findSolutions({ ...player, cards: nextCards }, this.currentOperators, 1).length) continue;
      player.cards = nextCards;
      player.itemUsesThisRound += 1;
      this.emit({ type: 'state_changed' });
      return true;
    }
    return false;
  }

  private scheduleAiAttempt(): void {
    const aiPlayer = [...this.players.values()].find((player) => player.isBot);
    if (!aiPlayer?.canBuzz || this.phase !== 'ROLLING' || !this.currentOperators || this.isEmpty()) return;

    const profile = AI_PROFILES[this.difficulty];
    if (!this.aiWillAttempt) return;

    const solutions = this.findSolutions(aiPlayer, this.currentOperators, 30);
    if (solutions.length === 0) return;

    const remainingRoundMs = this.roundTimerEnd ? this.roundTimerEnd - Date.now() : GAME_CONFIG.ROUND_TIMEOUT_MS;
    const maxDelay = Math.min(profile.maxBuzzDelayMs, remainingRoundMs - 1);
    if (maxDelay < profile.minBuzzDelayMs) return;
    const buzzDelay = this.randomBetween(profile.minBuzzDelayMs, maxDelay);
    // A mistake still has to use real cards and dice, and goes through normal scoring.
    const mistake = Math.random() < profile.mistakeChance
      ? this.findSolutions(aiPlayer, this.currentOperators, 1, false)[0]
      : undefined;
    const selectedSolution = mistake ?? this.pickRandom(solutions);

    this.aiBuzzTimer = setTimeout(() => {
      this.aiBuzzTimer = null;
      if (this.phase !== 'ROLLING' || this.buzzedPlayerId !== null || this.isEmpty()) return;

      this.handleBuzz(aiPlayer.id);
      if (this.buzzedPlayerId !== aiPlayer.id) return;

      const submitDelay = this.randomBetween(profile.minSubmitDelayMs, profile.maxSubmitDelayMs);
      this.aiSubmitTimer = setTimeout(() => {
        if (this.phase === 'BUZZED' && this.buzzedPlayerId === aiPlayer.id) {
          this.handleSubmit(aiPlayer.id, selectedSolution);
        }
      }, submitDelay);
    }, buzzDelay);
  }

  private findSolutions(player: Player, operators: Operator[], limit: number, match = true): FormulaSubmission[] {
    const solutions: FormulaSubmission[] = [];
    const remainingNumbers = this.getRemainingNumbers(player);
    const cardOrders = this.getDistinctCardOrders(player.cards);
    const operatorOrders = this.uniquePermutations(operators, GAME_CONFIG.CARDS_IN_FORMULA - 1) as [Operator, Operator, Operator][];

    for (const cards of cardOrders) {
      const values = cards.map((card) => card.value) as CardValues;
      for (const operatorOrder of operatorOrders) {
        const { value } = evaluate(values, operatorOrder);
        if (value === null || remainingNumbers.has(value) !== match) continue;

        solutions.push({
          cardIds: cards.map((card) => card.id) as [string, string, string, string],
          operators: operatorOrder,
        });
        if (solutions.length >= limit) return solutions;
      }
    }

    return solutions;
  }

  private releaseBuzzer(reason: 'timeout' | 'fail'): void {
    if (this.phase !== 'BUZZED') return;

    const player = this.buzzedPlayerId && this.players.get(this.buzzedPlayerId);
    if (player) player.canBuzz = false;
    this.clearTimers();
    this.phase = 'ROLLING';
    this.buzzedPlayerId = null;
    this.buzzTimerEnd = null;

    const remainingMs = this.roundTimerEnd ? this.roundTimerEnd - Date.now() : 0;
    if (remainingMs > 0) this.scheduleAiAttempt();
    const humanCanBuzz = [...this.players.values()].some(
      (player) => !player.isBot && player.canBuzz && player.isConnected
    );
    if (remainingMs > 0 && (humanCanBuzz || this.aiBuzzTimer)) {
      this.roundTimer = setTimeout(() => this.onRoundTimeout(), remainingMs);
      this.emit({ type: 'state_changed' });
    } else {
      this.onRoundTimeout(reason);
    }
  }

  private onRoundTimeout(reason: 'timeout' | 'fail' = 'timeout'): void {
    if (this.phase === 'GAME_OVER') return;
    this.phase = 'ROLLING';
    this.buzzedPlayerId = null;
    this.buzzTimerEnd = null;
    this.roundTimerEnd = null;
    this.currentOperators = null;

    this.emit({ type: 'dice_reset', reason });
    this.emit({ type: 'state_changed' });
    this.rollDice();
  }

  private dealCards(count: number): Card[] {
    const cards: Card[] = [];
    for (let i = 0; i < count; i++) {
      const value = (Math.floor(Math.random() * GAME_CONFIG.CARD_VALUE_MAX) + 1) as CardValue;
      cards.push({ id: uuidv4(), value });
    }
    return cards;
  }

  private drawOperators(): [Operator, Operator, Operator] {
    // Include the player's hand even during the reconnect grace period.
    const hands = [...this.players.values()].map((player) => ({
      targets: this.getRemainingNumbers(player),
      orders: this.getDistinctCardOrders(player.cards).map((cards) => cards.map((card) => card.value) as CardValues),
    }));
    const candidates = this.getAllOperatorRolls()
      .map((operators) => this.scoreOperators(operators, hands))
      .filter((candidate) => candidate.playerCount === hands.length)
      .sort((a, b) => b.score - a.score);

    if (candidates.length === 0) return this.redealForSolvableRoll();
    return this.pickRandom(candidates.slice(0, 20)).operators;
  }

  private redealForSolvableRoll(): [Operator, Operator, Operator] {
    // One copy of 1..6 plus any two cards covers every target with +, - and ★.
    for (const player of this.players.values()) {
      const cards = this.dealCards(GAME_CONFIG.CARDS_PER_PLAYER);
      for (let i = 0; i < GAME_CONFIG.CARD_VALUE_MAX; i++) cards[i].value = (i + 1) as CardValue;
      for (let i = cards.length - 1; i > 0; i--) {
        const j = this.randomBetween(0, i);
        [cards[i], cards[j]] = [cards[j], cards[i]];
      }
      player.cards = cards;
    }
    return ['+', '-', '★'];
  }

  private getAllOperatorRolls(): [Operator, Operator, Operator][] {
    const rolls: [Operator, Operator, Operator][] = [];
    const seen = new Set<string>();

    for (const first of GAME_CONFIG.OPERATORS) {
      for (const second of GAME_CONFIG.OPERATORS) {
        for (const third of GAME_CONFIG.OPERATORS) {
          const roll = [first, second, third] as [Operator, Operator, Operator];
          const key = [...roll].sort().join('|');
          if (seen.has(key)) continue;
          seen.add(key);
          rolls.push(roll);
        }
      }
    }

    return rolls;
  }

  private scoreOperators(
    operators: [Operator, Operator, Operator],
    hands: { targets: Set<number>; orders: CardValues[] }[],
  ): OperatorCandidateScore {
    const matchedNumbers = new Set<number>();
    const solutionCounts: number[] = [];
    let formulaCount = 0;
    const operatorOrders = this.uniquePermutations(operators, GAME_CONFIG.CARDS_IN_FORMULA - 1) as [Operator, Operator, Operator][];

    for (const { targets, orders } of hands) {
      let playerSolutions = 0;

      for (const values of orders) {
        for (const operatorOrder of operatorOrders) {
          const { value } = evaluate(values, operatorOrder);
          if (value !== null && targets.has(value)) {
            matchedNumbers.add(value);
            playerSolutions += 1;
            formulaCount += 1;
          }
        }
      }
      solutionCounts.push(playerSolutions);
    }

    const playersWithAnswer = solutionCounts.filter((count) => count > 0).length;
    const minSolutions = solutionCounts.length > 0 ? Math.min(...solutionCounts) : 0;
    const maxSolutions = solutionCounts.length > 0 ? Math.max(...solutionCounts) : 0;
    const solutionGap = maxSolutions - minSolutions;

    return {
      operators,
      playerCount: playersWithAnswer,
      score:
        matchedNumbers.size * 100 +
        playersWithAnswer * 300 +
        minSolutions * 4 +
        formulaCount -
        solutionGap * 2,
    };
  }

  private operatorsMatchCurrentDice(operators: [Operator, Operator, Operator]): boolean {
    if (!this.currentOperators || this.currentOperators.length !== operators.length) return false;
    const submitted = [...operators].sort();
    const current = [...this.currentOperators].sort();
    return submitted.every((operator, index) => operator === current[index]);
  }

  private randomBetween(min: number, max: number): number {
    return Math.floor(Math.random() * (max - min + 1)) + min;
  }

  private pickRandom<T>(items: T[]): T {
    return items[Math.floor(Math.random() * items.length)];
  }

  private getDistinctCardOrders(cards: Card[]): CardOrder[] {
    return this.permutations(cards, GAME_CONFIG.CARDS_IN_FORMULA, (card) => card.value) as CardOrder[];
  }

  private uniquePermutations<T>(arr: T[], r: number): T[][] {
    return this.permutations(arr, r, (item) => item);
  }

  private permutations<T>(arr: T[], r: number, keyOf: (item: T) => unknown): T[][] {
    if (r === 0) return [[]];
    const result: T[][] = [];
    const seen = new Set<unknown>();
    for (let i = 0; i < arr.length; i++) {
      const key = keyOf(arr[i]);
      if (seen.has(key)) continue;
      seen.add(key);
      const rest = [...arr.slice(0, i), ...arr.slice(i + 1)];
      for (const permutation of this.permutations(rest, r - 1, keyOf)) {
        result.push([arr[i], ...permutation]);
      }
    }
    return result;
  }

  private generateWinningNumbers(): number[] {
    const numbers = new Set<number>();
    while (numbers.size < GAME_CONFIG.WINNING_NUMBER_COUNT) {
      const number =
        Math.floor(Math.random() * (GAME_CONFIG.WINNING_NUMBER_MAX - GAME_CONFIG.WINNING_NUMBER_MIN + 1)) +
        GAME_CONFIG.WINNING_NUMBER_MIN;
      numbers.add(number);
    }
    return [...numbers].sort((a, b) => a - b);
  }

  private getRemainingNumbers(player: Player): Set<number> {
    return new Set(this.winningNumbers.filter((number) => !player.completedNumbers.includes(number)));
  }

  private clearTimers(): void {
    if (this.buzzTimer) clearTimeout(this.buzzTimer);
    if (this.roundTimer) clearTimeout(this.roundTimer);
    if (this.aiBuzzTimer) clearTimeout(this.aiBuzzTimer);
    if (this.aiSubmitTimer) clearTimeout(this.aiSubmitTimer);
    this.buzzTimer = null;
    this.roundTimer = null;
    this.aiBuzzTimer = null;
    this.aiSubmitTimer = null;
  }

  toSnapshot(): GameRoomState {
    const players: PlayerSnapshot[] = [...this.players.values()].map((player) => ({
      id: player.id,
      name: player.name,
      cards: player.cards,
      completedNumbers: player.completedNumbers,
      canBuzz: player.canBuzz,
      itemUsesThisRound: player.itemUsesThisRound,
      isConnected: player.isConnected,
      isBot: player.isBot,
    }));

    return {
      id: this.id,
      hostId: this.hostId,
      difficulty: this.difficulty,
      phase: this.phase,
      winningNumbers: this.winningNumbers,
      currentOperators: this.currentOperators,
      players,
      buzzedPlayerId: this.buzzedPlayerId,
      buzzTimerEnd: this.buzzTimerEnd,
      roundTimerEnd: this.roundTimerEnd,
      winner: this.winner,
    };
  }

  destroy(): void {
    this.clearTimers();
    this.listeners = [];
  }
}
