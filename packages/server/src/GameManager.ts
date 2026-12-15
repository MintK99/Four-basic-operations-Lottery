import { v4 as uuidv4 } from 'uuid';
import { GameRoom, GameRoomEvent } from './GameRoom';
import { Server, Socket } from 'socket.io';
import {
  ClientToServerEvents,
  ServerToClientEvents,
  FormulaSubmission,
  SubmitResponse,
  GameDifficulty,
  GAME_CONFIG,
} from '@lottery/shared';

type AppSocket = Socket<ClientToServerEvents, ServerToClientEvents>;
type AppServer = Server<ClientToServerEvents, ServerToClientEvents>;

interface SessionInfo {
  playerId: string;
  roomId: string;
  resumeToken: string;
}

interface DisconnectedSession {
  session: SessionInfo;
  timer: ReturnType<typeof setTimeout>;
  expiresAt: number;
}

export class GameManager {
  private rooms: Map<string, GameRoom> = new Map();
  private sessions: Map<string, SessionInfo> = new Map();
  private disconnectedSessions = new Map<string, DisconnectedSession>();
  private io: AppServer;

  constructor(io: AppServer) {
    this.io = io;
  }

  createRoom(socket: AppSocket, playerName: string, difficulty: GameDifficulty = 'easy'): SessionInfo {
    if (this.sessions.has(socket.id)) throw new Error('이미 진행 중인 대결이 있습니다.');
    if (!['easy', 'normal', 'hard'].includes(difficulty)) throw new Error('난이도를 확인해 주세요.');
    const playerId = uuidv4();
    const room = new GameRoom(playerId, difficulty);
    this.rooms.set(room.id, room);
    this.setupRoomEvents(room);

    socket.join(room.id);
    const session = { playerId, roomId: room.id, resumeToken: uuidv4() };
    this.sessions.set(socket.id, session);
    room.addPlayer(socket.id, playerId, playerName);
    room.addAiPlayer();
    room.startGame();

    return session;
  }

  joinRoom(
    socket: AppSocket,
    roomId: string,
    playerName: string
  ): { ok: boolean; playerId?: string; resumeToken?: string; message?: string } {
    if (this.sessions.has(socket.id)) return { ok: false, message: '이미 진행 중인 대결이 있습니다.' };
    const room = this.rooms.get(roomId);
    if (!room) return { ok: false, message: '룸을 찾을 수 없습니다.' };

    const playerId = uuidv4();
    socket.join(roomId);
    const resumeToken = uuidv4();
    this.sessions.set(socket.id, { playerId, roomId, resumeToken });
    room.addPlayer(socket.id, playerId, playerName);

    return { ok: true, playerId, resumeToken };
  }

  resumeRoom(socket: AppSocket, token: string): { ok: boolean; message?: string } {
    if (this.sessions.get(socket.id)?.resumeToken === token && typeof token === 'string') return { ok: true };
    const disconnected = this.disconnectedSessions.get(token);
    const room = disconnected && this.rooms.get(disconnected.session.roomId);
    if (this.sessions.has(socket.id) || !disconnected || !room || Date.now() >= disconnected.expiresAt) {
      return { ok: false, message: '대결 복구 시간이 지났습니다. 새 대결을 시작해 주세요.' };
    }

    clearTimeout(disconnected.timer);
    this.disconnectedSessions.delete(token);
    socket.join(room.id);
    this.sessions.set(socket.id, disconnected.session);
    room.reconnectPlayer(disconnected.session.playerId, socket.id);
    return { ok: true };
  }

  startGame(socketId: string): { ok: boolean; message?: string } {
    const session = this.sessions.get(socketId);
    if (!session) return { ok: false, message: '세션을 찾을 수 없습니다.' };

    const room = this.rooms.get(session.roomId);
    if (!room) return { ok: false, message: '룸을 찾을 수 없습니다.' };
    if (room.hostId !== session.playerId) return { ok: false, message: '플레이어만 게임을 시작할 수 있습니다.' };

    room.startGame();
    return { ok: true };
  }

  handleBuzz(socketId: string): void {
    const session = this.sessions.get(socketId);
    if (!session) return;
    this.rooms.get(session.roomId)?.handleBuzz(session.playerId);
  }

  handleSubmit(socketId: string, submission: FormulaSubmission): SubmitResponse {
    const session = this.sessions.get(socketId);
    const response = session && this.rooms.get(session.roomId)?.handleSubmit(session.playerId, submission);
    return response ?? { ok: false, message: '진행 중인 대결을 찾을 수 없습니다.' };
  }

  handleUseItem(socketId: string, cardId: string): boolean {
    const session = this.sessions.get(socketId);
    if (!session) return false;
    return this.rooms.get(session.roomId)?.handleUseItem(session.playerId, cardId) ?? false;
  }

  handleRerollDice(socketId: string): { ok: boolean; message?: string } {
    const session = this.sessions.get(socketId);
    if (!session) return { ok: false, message: '세션을 찾을 수 없습니다.' };
    const room = this.rooms.get(session.roomId);
    if (!room) return { ok: false, message: '룸을 찾을 수 없습니다.' };
    if (room.hostId !== session.playerId) return { ok: false, message: '플레이어만 사용할 수 있습니다.' };
    room.forceRerollDice();
    return { ok: true };
  }

  handleRedrawNumbers(socketId: string): { ok: boolean; message?: string } {
    const session = this.sessions.get(socketId);
    if (!session) return { ok: false, message: '세션을 찾을 수 없습니다.' };
    const room = this.rooms.get(session.roomId);
    if (!room) return { ok: false, message: '룸을 찾을 수 없습니다.' };
    if (room.hostId !== session.playerId) return { ok: false, message: '플레이어만 사용할 수 있습니다.' };
    room.forceRedrawNumbers();
    return { ok: true };
  }

  leaveRoom(socket: AppSocket): void {
    const session = this.sessions.get(socket.id);
    if (!session) return;
    this.sessions.delete(socket.id);
    socket.leave(session.roomId);
    const room = this.rooms.get(session.roomId);
    if (!room) return;
    room.removePlayer(session.playerId);
    if (room.isEmpty()) {
      room.destroy();
      this.rooms.delete(room.id);
    }
  }

  handleDisconnect(socketId: string): void {
    const session = this.sessions.get(socketId);
    if (!session) return;

    this.sessions.delete(socketId);
    const room = this.rooms.get(session.roomId);
    if (!room) return;
    room.removePlayer(session.playerId);

    const expiresAt = Date.now() + GAME_CONFIG.RECONNECT_GRACE_MS;
    const timer = setTimeout(() => {
      this.disconnectedSessions.delete(session.resumeToken);
      const canResume = [...this.disconnectedSessions.values()].some(
        (entry) => entry.session.roomId === room.id && entry.expiresAt > Date.now()
      );
      if (room.isEmpty() && !canResume) {
        room.destroy();
        this.rooms.delete(room.id);
      }
    }, GAME_CONFIG.RECONNECT_GRACE_MS);
    this.disconnectedSessions.set(session.resumeToken, { session, timer, expiresAt });
  }

  private setupRoomEvents(room: GameRoom): void {
    room.on((event: GameRoomEvent) => {
      switch (event.type) {
        case 'state_changed':
          this.io.to(room.id).emit('room:state', room.toSnapshot());
          break;
        case 'dice_rolled':
          this.io.to(room.id).emit('game:dice_rolled', {
            operators: event.operators,
            roundTimerEnd: event.roundTimerEnd,
          });
          break;
        case 'buzz_granted':
          this.io.to(room.id).emit('game:buzz_granted', {
            playerId: event.playerId,
            playerName: event.playerName,
            buzzTimerEnd: event.buzzTimerEnd,
          });
          break;
        case 'submit_result':
          this.io.to(room.id).emit('game:submit_result', event.payload);
          break;
        case 'dice_reset':
          this.io.to(room.id).emit('game:dice_reset', { reason: event.reason });
          break;
        case 'game_over':
          this.io.to(room.id).emit('game:over', {
            winnerId: event.winnerId,
            winnerName: event.winnerName,
          });
          break;
      }
    });
  }
}
