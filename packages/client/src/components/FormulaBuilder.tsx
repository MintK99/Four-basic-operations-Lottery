import { PencilLine, RotateCcw } from 'lucide-react';
import { useState } from 'react';
import { Card, Operator, FormulaSubmission } from '@lottery/shared';
import { useGameStore, useMyPlayer } from '../store/gameStore';
import socket from '../socket';

const OPERATOR_DISPLAY: Record<Operator, string> = {
  '+': '+', '-': '−', '×': '×', '÷': '÷', '^': '^', '★': '★',
};

export function FormulaBuilder() {
  const { roomState, playerId, addNotification } = useGameStore();
  const myPlayer = useMyPlayer();
  if (!roomState || !myPlayer) return null;

  const { phase, buzzedPlayerId, buzzTimerEnd, currentOperators } = roomState;
  if (phase !== 'BUZZED' || buzzedPlayerId !== playerId || currentOperators?.length !== 3) return null;

  return (
    <FormulaInput
      key={buzzTimerEnd}
      cards={myPlayer.cards}
      currentOperators={currentOperators}
      onError={(message) => addNotification(message, 'error')}
    />
  );
}

function FormulaInput({ cards, currentOperators, onError }: {
  cards: Card[];
  currentOperators: Operator[];
  onError: (message: string) => void;
}) {
  const [cardIds, setCardIds] = useState<(string | null)[]>([null, null, null, null]);
  // 주사위 인덱스(0·1·2)를 저장 — 어떤 주사위가 어느 슬롯에 들어갔는지 추적
  const [opSlots, setOpSlots] = useState<(number | null)[]>([null, null, null]);

  const [submitting, setSubmitting] = useState(false);
  const cardSlots = cardIds.map((id) => cards.find((card) => card.id === id) ?? null);

  // 이미 사용된 카드 id
  const usedCardIds = new Set(cardSlots.filter(Boolean).map((c) => c!.id));
  // 이미 사용된 주사위 인덱스
  const usedDiceIndices = new Set(opSlots.filter((v) => v !== null) as number[]);

  function placeCard(card: Card, slotIndex: number) {
    setCardIds((prev) => {
      const next = [...prev];
      next[slotIndex] = card.id;
      return next;
    });
  }

  function removeCard(slotIndex: number) {
    setCardIds((prev) => {
      const next = [...prev];
      next[slotIndex] = null;
      return next;
    });
  }

  function placeOperator(diceIndex: number, formulaSlot: number) {
    setOpSlots((prev) => {
      const next = [...prev];
      next[formulaSlot] = diceIndex;
      return next;
    });
  }

  function removeOperator(formulaSlot: number) {
    setOpSlots((prev) => {
      const next = [...prev];
      next[formulaSlot] = null;
      return next;
    });
  }

  function resetSlots() {
    setCardIds([null, null, null, null]);
    setOpSlots([null, null, null]);
  }

  // opSlots의 주사위 인덱스를 실제 연산자 값으로 변환
  const resolvedOps = opSlots.map((idx) => (idx !== null ? currentOperators[idx] : null));

  const allCardsFilled = cardSlots.every(Boolean);
  const allOpsFilled = resolvedOps.every(Boolean);
  const canSubmit = allCardsFilled && allOpsFilled;

  const previewFormula = canSubmit
    ? cardSlots
        .map((card, index) => {
          const op = resolvedOps[index];
          return `${card!.value}${op ? OPERATOR_DISPLAY[op] : ''}`;
        })
        .join('')
    : '';

  function handleSubmit() {
    if (!canSubmit || submitting) return;
    const ids = cardSlots.map((c) => c!.id) as [string, string, string, string];
    const ops = resolvedOps as [Operator, Operator, Operator];
    const submission: FormulaSubmission = { cardIds: ids, operators: ops };
    setSubmitting(true);
    socket.timeout(5_000).emit('game:submit', submission, (err, res) => {
      setSubmitting(false);
      if (err || !res.ok) {
        onError(res?.message ?? '제출 응답을 받지 못했습니다.');
        return;
      }
      resetSlots();
    });
  }

  return (
    <section className="formula">
      <div className="section-title">
        <h2><PencilLine />수식 만들기</h2>
        <button onClick={resetSlots} disabled={submitting} className="tool-button"
          title="초기화" aria-label="초기화">
          <RotateCcw size={17} />
        </button>
      </div>
      <div className="slots">
        {cardSlots.map((card, i) => {
          const op = resolvedOps[i];
          return (
            <div key={i} className="contents">
              <button type="button" disabled={!card || submitting}
                aria-label={card ? `${card.value} 카드 빼기` : '빈 카드 칸'}
                onClick={() => removeCard(i)} className="number-card">
                {card?.value ?? '?'}
              </button>
              {i < 3 && (
                <button type="button" disabled={!op || submitting}
                  aria-label={op ? `${op} 연산자 빼기` : '빈 연산자 칸'}
                  onClick={() => removeOperator(i)} className="operator" data-op={op}>
                  {op ? OPERATOR_DISPLAY[op] : '·'}
                </button>
              )}
            </div>
          );
        })}
      </div>
      <p>카드 선택 (4장)</p>
      <div className="hand">
        {cards.map((card) => {
          const used = usedCardIds.has(card.id);
          const empty = cardSlots.indexOf(null);
          return (
            <button key={card.id} disabled={submitting || used || empty === -1}
              onClick={() => placeCard(card, empty)} className="number-card" aria-pressed={used}>
              {card.value}
            </button>
          );
        })}
      </div>
      <p>연산자 배치</p>
      <div className="operator-picker">
        {currentOperators.map((op, index) => {
          const placed = usedDiceIndices.has(index);
          const empty = opSlots.indexOf(null);
          return (
            <button key={index} disabled={submitting || placed || empty === -1}
              onClick={() => placeOperator(index, empty)}
              className="operator" data-op={op} aria-pressed={placed}>
              {OPERATOR_DISPLAY[op]}
            </button>
          );
        })}
      </div>
      <div className="preview"><span className="font-mono">{previewFormula}</span></div>
      <button onClick={handleSubmit} disabled={!canSubmit || submitting} className="primary w-full">
        제출
      </button>
    </section>
  );
}
