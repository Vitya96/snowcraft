// === PEERJS WEBRTC P2P SERVERLESS NETWORKING ===
// Allows 100% static hosting on GitHub Pages with zero backend servers.
// Host acts as authoritative simulation peer (Team Red);
// Guest sends continuous GUEST_INPUT packets (Team Green) & receives authoritative STATE_SYNC.

import Peer, { DataConnection } from 'peerjs';
import { NetworkMessage } from '../types';

export type ConnectionRole = 'host' | 'guest';

export class PeerNetwork {
  private peer: Peer | null = null;
  private conn: DataConnection | null = null;

  public isHost: boolean = false;
  public roomCode: string | null = null;
  public isConnected: boolean = false;

  public onMessage?: (msg: NetworkMessage) => void;

  // Multi-subscriber event lists so Game and UI (main.ts) never overwrite each other
  private connectedListeners: Array<(role: ConnectionRole) => void> = [];
  private disconnectedListeners: Array<() => void> = [];
  private errorListeners: Array<(err: string) => void> = [];

  // Backward-compatible property setters that register listeners cleanly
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
   * Host creates a room with short code (strictly Team Red)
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
      console.log('[PeerJS] Incoming guest connection...');
      // Close any stale previous connection cleanly
      if (this.conn && this.conn !== connection) {
        try { this.conn.close(); } catch (_) {}
      }
      this.conn = connection;
      this.setupConnectionHandlers(connection, 'host');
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
   * Guest joins an existing room by code (strictly Team Green)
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

      this.conn = connection;
      this.setupConnectionHandlers(connection, 'guest', onSuccess);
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
      let userMsg = 'Failed to connect to room';
      if (err.type === 'peer-unavailable') {
        userMsg = 'Room code not found. Check the code or ensure Host is active.';
      }
      this.emitError(userMsg);
    });
  }

  private setupConnectionHandlers(
    conn: DataConnection,
    role: ConnectionRole,
    onOpenExtra?: () => void
  ): void {
    const handleOpen = () => {
      if (this.conn !== conn) return;
      console.log(`[PeerJS] DataChannel OPEN (${role})`);
      this.isConnected = true;
      this.emitConnected(role);
      onOpenExtra?.();
    };

    if (conn.open) {
      handleOpen();
    } else {
      conn.on('open', handleOpen);
    }

    conn.on('data', (data) => {
      if (this.conn !== conn) return;
      if (this.onMessage && data && typeof data === 'object') {
        this.onMessage(data as NetworkMessage);
      }
    });

    conn.on('close', () => {
      if (this.conn !== conn) return;
      console.log(`[PeerJS] DataChannel closed (${role})`);
      this.isConnected = false;
      this.conn = null;
      this.emitDisconnected();
    });

    conn.on('error', (err) => {
      if (this.conn !== conn) return;
      console.error(`[PeerJS] DataChannel error (${role}):`, err);
      this.isConnected = false;
      this.emitError(err.message || 'Peer connection error');
      this.emitDisconnected();
    });

    // Monitor ICE connection drops so silent drops are surfaced immediately
    conn.on('iceStateChanged', (iceState) => {
      if (this.conn !== conn) return;
      if (iceState === 'failed' || iceState === 'disconnected' || iceState === 'closed') {
        console.warn(`[PeerJS] ICE state changed to ${iceState} (${role})`);
        if (iceState === 'failed' || iceState === 'closed') {
          this.isConnected = false;
          this.emitDisconnected();
        }
      }
    });
  }

  public send(msg: NetworkMessage): void {
    if (this.conn && this.conn.open) {
      try {
        this.conn.send(msg);
      } catch (e) {
        console.warn('[PeerJS] Send error:', e);
      }
    }
  }

  public disconnect(): void {
    const wasConnected = this.isConnected;
    if (this.conn) {
      const oldConn = this.conn;
      this.conn = null;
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
