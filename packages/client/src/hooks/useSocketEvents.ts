import { useEffect, useState } from 'react';
import { GAME_CONFIG } from '@lottery/shared';
import socket from '../socket';
import { useGameStore } from '../store/gameStore';

export function useSocketEvents() {
  const { setRoomState, addNotification } = useGameStore();
  const [recovering, setRecovering] = useState(false);

  useEffect(() => {
    let recoveryTimer: ReturnType<typeof setTimeout> | undefined;

    function abandonGame(message: string) {
      clearTimeout(recoveryTimer);
      recoveryTimer = undefined;
      useGameStore.getState().reset();
      setRecovering(false);
      socket.disconnect();
      addNotification(message, 'error');
    }

    function onDisconnect() {
      if (!useGameStore.getState().resumeToken) return;
      setRecovering(true);
      recoveryTimer ??= setTimeout(() => {
        abandonGame('연결을 복구하지 못했습니다. 새 대결을 시작해 주세요.');
      }, GAME_CONFIG.RECONNECT_GRACE_MS);
    }

    function onConnect() {
      const { resumeToken } = useGameStore.getState();
      if (!resumeToken || recoveryTimer === undefined) return;
      socket.timeout(5_000).emit('room:resume', { token: resumeToken }, (error, res) => {
        if (useGameStore.getState().resumeToken !== resumeToken || !socket.connected) return;
        if (error || !res.ok) {
          abandonGame(res?.message ?? '대결을 복구하지 못했습니다. 새 대결을 시작해 주세요.');
          return;
        }
        clearTimeout(recoveryTimer);
        recoveryTimer = undefined;
        setRecovering(false);
      });
    }

    socket.on('disconnect', onDisconnect);
    socket.on('connect', onConnect);
    socket.on('room:state', (state) => {
      setRoomState(state);
    });

    socket.on('game:submit_result', (payload) => {
      if (payload.success) {
        addNotification(
          `✅ ${payload.playerName}: ${payload.formula} = ${payload.matchedNumber} 성공!`,
          'success'
        );
      } else {
        addNotification(
          `❌ ${payload.playerName}: ${payload.formula} = ${payload.result ?? '무효'} 실패`,
          'error'
        );
      }
    });

    socket.on('game:dice_reset', ({ reason }) => {
      if (reason === 'timeout') addNotification('시간 초과! 주사위를 다시 굴립니다.', 'info');
    });

    socket.on('game:over', ({ winnerName }) => {
      addNotification(`🏆 ${winnerName} 승리!`, 'success');
    });

    socket.on('error', ({ message }) => {
      addNotification(message, 'error');
    });

    return () => {
      clearTimeout(recoveryTimer);
      socket.off('disconnect', onDisconnect);
      socket.off('connect', onConnect);
      socket.off('room:state');
      socket.off('game:submit_result');
      socket.off('game:dice_reset');
      socket.off('game:over');
      socket.off('error');
    };
  }, [setRoomState, addNotification]);

  return recovering;
}
