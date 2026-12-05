// === PEERJS WEBRTC P2P SERVERLESS NETWORKING ===
// Allows 100% static hosting on Vercel/GitHub Pages with zero backend servers.
// Host acts as authoritative simulation peer; Guest sends inputs & receives world state.

import Peer, { DataConnection } from 'peerjs';
import { NetworkMessage } from '../types';

export class PeerNetwork {
  private peer: Peer | null = null;
  private conn: DataConnection | null = null;

  public isHost: boolean = false;
  public roomCode: string | null = null;
  public isConnected: boolean = false;

  public onMessage?: (msg: NetworkMessage) => void;
  public onConnected?: (role: 'host' | 'guest') => void;
  public onDisconnected?: () => void;
  public onError?: (err: string) => void;

  constructor() {}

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
   * Host creates a room with short code
   */
  public createRoom(onReady: (code: string) => void): void {
    this.disconnect();
    this.isHost = true;
    const code = this.generateCode();
    this.roomCode = code;

    const peerId = `snowcraft-v1-${code.toLowerCase()}`;
    this.peer = new Peer(peerId, {
      debug: 1
    });

    this.peer.on('open', (id) => {
      console.log('[PeerJS] Host room open with ID:', id);
      onReady(code);
    });

    this.peer.on('connection', (connection) => {
      console.log('[PeerJS] Guest connected to Host');
      this.conn = connection;
      this.setupConnectionHandlers(this.conn);
      this.isConnected = true;
      this.onConnected?.('host');
    });

    this.peer.on('error', (err) => {
      console.error('[PeerJS] Host error:', err);
      if (err.type === 'unavailable-id') {
        // Retry with a fresh code if collision
        this.createRoom(onReady);
      } else {
        this.onError?.(err.message || 'Host network error');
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

    this.peer = new Peer({
      debug: 1
    });

    this.peer.on('open', () => {
      const hostPeerId = `snowcraft-v1-${cleanCode.toLowerCase()}`;
      console.log('[PeerJS] Connecting to host:', hostPeerId);
      const connection = this.peer!.connect(hostPeerId, {
        reliable: true
      });

      this.conn = connection;
      this.setupConnectionHandlers(this.conn);

      this.conn.on('open', () => {
        console.log('[PeerJS] Connected to Host DataChannel successfully!');
        this.isConnected = true;
        this.onConnected?.('guest');
        onSuccess();
      });
    });

    this.peer.on('error', (err) => {
      console.error('[PeerJS] Guest error:', err);
      let userMsg = 'Failed to connect to room';
      if (err.type === 'peer-unavailable') {
        userMsg = 'Room code not found. Check the code or ensure Host is active.';
      }
      this.onError?.(userMsg);
    });
  }

  private setupConnectionHandlers(conn: DataConnection): void {
    conn.on('data', (data) => {
      if (this.onMessage && data) {
        this.onMessage(data as NetworkMessage);
      }
    });

    conn.on('close', () => {
      console.log('[PeerJS] Connection closed');
      this.isConnected = false;
      this.onDisconnected?.();
    });

    conn.on('error', (err) => {
      console.error('[PeerJS] Connection error:', err);
      this.onError?.(err.message || 'Peer connection error');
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
    if (this.conn) {
      try { this.conn.close(); } catch (_) {}
      this.conn = null;
    }
    if (this.peer) {
      try { this.peer.destroy(); } catch (_) {}
      this.peer = null;
    }
    this.isConnected = false;
    this.roomCode = null;
    this.isHost = false;
  }
}
