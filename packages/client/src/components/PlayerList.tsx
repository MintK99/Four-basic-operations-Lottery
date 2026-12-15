import { Bot, UserRound, ChartNoAxesColumn } from 'lucide-react';
import { useGameStore } from '../store/gameStore';
import { GAME_CONFIG } from '@lottery/shared';

export function PlayerList() {
  const { roomState, playerId } = useGameStore();
  if (!roomState) return null;

  const { players, buzzedPlayerId } = roomState;

  return (
    <section className="standings">
      <h2><ChartNoAxesColumn />대결 현황</h2>
      {players.map((player) => {
        const isMe = player.id === playerId;
        const progress = player.completedNumbers.length;
        const Avatar = player.isBot ? Bot : UserRound;
        return (
          <div key={player.id} className={player.isBot ? 'player bot' : 'player'}
            data-active={player.id === buzzedPlayerId} data-online={player.isConnected}>
            <div className="player-label">
              <span className="avatar"><Avatar size={18} /></span>
              <strong className="truncate">{player.name}</strong>
              {isMe && <span className="my-label">나</span>}
              <span className="score">{progress} / {GAME_CONFIG.WINNING_NUMBER_COUNT}</span>
            </div>
            <div className="track">
              <div style={{ width: `${progress * 100 / GAME_CONFIG.WINNING_NUMBER_COUNT}%` }} />
            </div>
            <div className="scored">
              {player.completedNumbers.map(number => <span key={number}>{number}</span>)}
            </div>
          </div>
        );
      })}
    </section>
  );
}
