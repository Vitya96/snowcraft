// === PEERJS WEBRTC P2P SERVERLESS NETWORKING (UP TO 3 PLAYERS IN ONE ROOM!) ===
// Host acts as authoritative simulation peer (P1);
// Up to 2 remote Guests (P2 & P3) connect via WebRTC DataChannels, stream GUEST_INPUT,
// and receive authoritative STATE_SYNC broadcasts with zero backend servers.

import Peer, { DataConnection } from 'peerjs';
import { NetworkMessage } from '../types';

export type ConnectionRole = 'host' | 'guest';

export class PeerNetwork {
  private peer: Peer | null = null;
  private hostConns: Map<string, DataConnection> = new Map();
  private clientConn: DataConnection | null = null;
  public readonly maxGuests: number = 2; // Host + up to 2 guests = 3 human players max

  public isHost: boolean = false;
  public roomCode: string | null = null;
  public isConnected: boolean = false;

  public onMessage?: (msg: NetworkMessage, peerId: string) => void;
  public onPeerConnected?: (peerId: string) => void;
  public onPeerDisconnected?: (peerId: string) => void;

  // Multi-subscriber event lists so Game and UI (main.ts) never overwrite each other
  private connectedListeners: Array<(role: ConnectionRole) => void> = [];
  private disconnectedListeners: Array<() => void> = [];
  private errorListeners: Array<(err: string) => void> = [];

  public set onConnected(fn: ((role: ConnectionRole) => void) | undefined) {
    if (fn) this.connectedListeners.push(fn);
  }
  public set onDisconnected(fn: (() => void) | undefined) {
    if (fn) this.disconnectedListeners.push(fn);
  }
  public set onError(fn: ((err: string) => void) | undefined) {
    if (fn) this.errorListeners.push(fn);
  }

  constructor() {}

  public get connectedGuestCount(): number {
    if (this.isHost) {
      let openCount = 0;
      for (const c of this.hostConns.values()) {
        if (c.open) openCount++;
      }
      return openCount;
    }
    return this.isConnected ? 1 : 0;
  }

  public getConnectedPeerIds(): string[] {
    if (!this.isHost) return [];
    const ids: string[] = [];
    for (const [id, conn] of this.hostConns.entries()) {
      if (conn.open) ids.push(id);
    }
    return ids;
  }

  private emitConnected(role: ConnectionRole): void {
    for (const fn of this.connectedListeners) {
      try { fn(role); } catch (e) { console.error('[PeerJS] onConnected handler error:', e); }
    }
  }

  private emitDisconnected(): void {
    for (const fn of this.disconnectedListeners) {
      try { fn(); } catch (e) { console.error('[PeerJS] onDisconnected handler error:', e); }
    }
  }

  private emitError(msg: string): void {
    for (const fn of this.errorListeners) {
      try { fn(msg); } catch (e) { console.error('[PeerJS] onError handler error:', e); }
    }
  }

  /**
   * Generates a 5-character readable room code
   */
  public generateCode(): string {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    let code = '';
    for (let i = 0; i < 5; i++) {
      code += chars.charAt(Math.floor(Math.random() * chars.length));
    }
    return code;
  }

  /**
   * Host creates a room with short code (accepts up to 2 remote peers -> 3 human players total!)
   */
  public createRoom(onReady: (code: string) => void): void {
    this.disconnect();
    this.isHost = true;
    const code = this.generateCode();
    this.roomCode = code;

    const peerId = `snowcraft-v1-${code.toLowerCase()}`;
    this.peer = new Peer(peerId, { debug: 1 });

    this.peer.on('open', (id) => {
      console.log('[PeerJS] Host room open with ID:', id);
      onReady(code);
    });

    this.peer.on('connection', (connection) => {
      const remoteId = connection.peer;
      console.log('[PeerJS] Incoming guest connection:', remoteId);

      // Clean up closed stale connections before checking capacity
      for (const [pid, c] of this.hostConns.entries()) {
        if (!c.open && pid !== remoteId) {
          this.hostConns.delete(pid);
        }
      }

      if (!this.hostConns.has(remoteId) && this.hostConns.size >= this.maxGuests) {
        console.warn('[PeerJS] Room is full (max 3 players). Rejecting:', remoteId);
        try { connection.close(); } catch (_) {}
        return;
      }

      this.hostConns.set(remoteId, connection);
      this.setupHostConnectionHandlers(connection);
    });

    this.peer.on('disconnected', () => {
      console.warn('[PeerJS] Host disconnected from signaling server; attempting reconnect...');
      if (this.peer && !this.peer.destroyed) {
        try { this.peer.reconnect(); } catch (_) {}
      }
    });

    this.peer.on('close', () => {
      if (this.isConnected) {
        this.isConnected = false;
        this.hostConns.clear();
        this.emitDisconnected();
      }
    });

    this.peer.on('error', (err) => {
      console.error('[PeerJS] Host error:', err);
      if (err.type === 'unavailable-id') {
        this.createRoom(onReady);
      } else {
        this.emitError(err.message || 'Host network error');
      }
    });
  }

  /**
   * Guest joins an existing room by code
   */
  public joinRoom(code: string, onSuccess: () => void): void {
    this.disconnect();
    this.isHost = false;
    const cleanCode = code.trim().toUpperCase();
    this.roomCode = cleanCode;

    this.peer = new Peer({ debug: 1 });

    this.peer.on('open', () => {
      const hostPeerId = `snowcraft-v1-${cleanCode.toLowerCase()}`;
      console.log('[PeerJS] Guest connecting to host:', hostPeerId);
      const connection = this.peer!.connect(hostPeerId, {
        reliable: true
      });

      this.clientConn = connection;
      this.setupClientConnectionHandlers(connection, onSuccess);
    });

    this.peer.on('disconnected', () => {
      console.warn('[PeerJS] Guest disconnected from signaling server; attempting reconnect...');
      if (this.peer && !this.peer.destroyed) {
        try { this.peer.reconnect(); } catch (_) {}
      }
    });

    this.peer.on('close', () => {
      if (this.isConnected) {
        this.isConnected = false;
        this.emitDisconnected();
      }
    });

    this.peer.on('error', (err) => {
      console.error('[PeerJS] Guest error:', err);
      let userMsg = 'Не вдалося підключитися до кімнати';
      if (err.type === 'peer-unavailable') {
        userMsg = 'Кімнату не знайдено. Перевір код або переконайся, що Хост онлайн.';
      }
      this.emitError(userMsg);
    });
  }

  private setupHostConnectionHandlers(conn: DataConnection): void {
    const peerId = conn.peer;

    const handleOpen = () => {
      if (this.hostConns.get(peerId) !== conn) return;
      console.log(`[PeerJS] Host DataChannel OPEN for guest: ${peerId}`);
      this.isConnected = true;
      this.onPeerConnected?.(peerId);
      this.emitConnected('host');
    };

    if (conn.open) {
      handleOpen();
    } else {
      conn.on('open', handleOpen);
    }

    conn.on('data', (data) => {
      if (this.hostConns.get(peerId) !== conn) return;
      if (this.onMessage && data && typeof data === 'object') {
        this.onMessage(data as NetworkMessage, peerId);
      }
    });

    const handleDrop = () => {
      if (this.hostConns.get(peerId) !== conn) return;
      console.log(`[PeerJS] Guest disconnected: ${peerId}`);
      this.hostConns.delete(peerId);
      this.isConnected = this.connectedGuestCount > 0;
      this.onPeerDisconnected?.(peerId);
      if (!this.isConnected) {
        this.emitDisconnected();
      }
    };

    conn.on('close', handleDrop);
    conn.on('error', (err) => {
      console.error(`[PeerJS] Host DataChannel error (${peerId}):`, err);
      this.emitError(err.message || 'Peer connection error');
      handleDrop();
    });
    conn.on('iceStateChanged', (iceState) => {
      if (this.hostConns.get(peerId) !== conn) return;
      if (iceState === 'failed' || iceState === 'closed') {
        handleDrop();
      }
    });
  }

  private setupClientConnectionHandlers(conn: DataConnection, onOpenExtra?: () => void): void {
    const hostId = conn.peer;

    const handleOpen = () => {
      if (this.clientConn !== conn) return;
      console.log('[PeerJS] Guest DataChannel OPEN');
      this.isConnected = true;
      this.emitConnected('guest');
      onOpenExtra?.();
    };

    if (conn.open) {
      handleOpen();
    } else {
      conn.on('open', handleOpen);
    }

    conn.on('data', (data) => {
      if (this.clientConn !== conn) return;
      if (this.onMessage && data && typeof data === 'object') {
        this.onMessage(data as NetworkMessage, hostId);
      }
    });

    const handleDrop = () => {
      if (this.clientConn !== conn) return;
      console.log('[PeerJS] Guest DataChannel closed');
      this.isConnected = false;
      this.clientConn = null;
      this.emitDisconnected();
    };

    conn.on('close', handleDrop);
    conn.on('error', (err) => {
      console.error('[PeerJS] Guest DataChannel error:', err);
      this.emitError(err.message || 'Peer connection error');
      handleDrop();
    });
    conn.on('iceStateChanged', (iceState) => {
      if (this.clientConn !== conn) return;
      if (iceState === 'failed' || iceState === 'closed') {
        handleDrop();
      }
    });
  }

  /**
   * Broadcasts to all open guest peers (Host) or sends to Host (Guest)
   */
  public send(msg: NetworkMessage): void {
    if (this.isHost) {
      for (const conn of this.hostConns.values()) {
        if (conn.open) {
          try {
            conn.send(msg);
          } catch (e) {
            console.warn('[PeerJS] Broadcast send error:', e);
          }
        }
      }
    } else if (this.clientConn && this.clientConn.open) {
      try {
        this.clientConn.send(msg);
      } catch (e) {
        console.warn('[PeerJS] Guest send error:', e);
      }
    }
  }

  /**
   * Host sends a targeted message to one specific connected guest peer
   */
  public sendTo(peerId: string, msg: NetworkMessage): void {
    if (!this.isHost) return;
    const conn = this.hostConns.get(peerId);
    if (conn && conn.open) {
      try {
        conn.send(msg);
      } catch (e) {
        console.warn(`[PeerJS] sendTo(${peerId}) error:`, e);
      }
    }
  }

  public disconnect(): void {
    const wasConnected = this.isConnected;
    for (const conn of this.hostConns.values()) {
      try { conn.close(); } catch (_) {}
    }
    this.hostConns.clear();
    if (this.clientConn) {
      const oldConn = this.clientConn;
      this.clientConn = null;
      try { oldConn.close(); } catch (_) {}
    }
    if (this.peer) {
      const oldPeer = this.peer;
      this.peer = null;
      try { oldPeer.destroy(); } catch (_) {}
    }
    this.isConnected = false;
    this.roomCode = null;
    this.isHost = false;
    if (wasConnected) {
      this.emitDisconnected();
    }
  }
}
