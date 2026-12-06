// === FIREBASE FIRESTORE LEADERBOARD & MATCH STATS SERVICE ===
// Bridges the modular Firestore CDN instance exposed on window.db & window.fsOps
// with persistent global leaderboards and local player career statistics.

import { AIDifficulty, GameMode } from '../types';

export interface MatchStats {
  kills: number;
  deaths: number;
  hits: number;
  throws: number;
  accuracy: number;
  durationSec: number;
  score: number;
  mode: GameMode;
  difficulty: AIDifficulty;
  result: 'victory' | 'defeat' | 'session';
}

export interface LeaderboardEntry {
  id?: string;
  playerName: string;
  score: number;
  kills: number;
  deaths: number;
  hits: number;
  throws: number;
  accuracy: number;
  durationSec: number;
  mode: string;
  difficulty: string;
  result: string;
  createdAt: number;
}

export interface CareerStats {
  matchesPlayed: number;
  wins: number;
  totalKills: number;
  totalHits: number;
  totalThrows: number;
  bestScore: number;
}

interface FirestoreOps {
  collection: (db: unknown, path: string, ...pathSegments: string[]) => unknown;
  addDoc: (colRef: unknown, data: Record<string, unknown>) => Promise<{ id: string }>;
  query: (colRef: unknown, ...constraints: unknown[]) => unknown;
  orderBy: (fieldPath: string, directionStr?: 'asc' | 'desc') => unknown;
  limit: (n: number) => unknown;
  getDocs: (q: unknown) => Promise<{
    forEach: (cb: (doc: { id: string; data: () => Record<string, unknown> }) => void) => void;
  }>;
}

declare global {
  interface Window {
    db?: unknown;
    fsOps?: FirestoreOps;
  }
}

const STORAGE_NAME_KEY = 'snowcraft_player_name';
const STORAGE_CAREER_KEY = 'snowcraft_career_stats';
const STORAGE_LOCAL_SCORES_KEY = 'snowcraft_local_leaderboard';
const COLLECTION_NAME = 'leaderboard';

export class LeaderboardService {
  public getSavedPlayerName(): string {
    try {
      return localStorage.getItem(STORAGE_NAME_KEY) || '';
    } catch {
      return '';
    }
  }

  public savePlayerName(name: string): string {
    const clean = name.trim().slice(0, 18);
    try {
      if (clean) localStorage.setItem(STORAGE_NAME_KEY, clean);
    } catch {
      // ignore storage errors
    }
    return clean;
  }

  public getCareerStats(): CareerStats {
    try {
      const raw = localStorage.getItem(STORAGE_CAREER_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<CareerStats>;
        return {
          matchesPlayed: Number(parsed.matchesPlayed) || 0,
          wins: Number(parsed.wins) || 0,
          totalKills: Number(parsed.totalKills) || 0,
          totalHits: Number(parsed.totalHits) || 0,
          totalThrows: Number(parsed.totalThrows) || 0,
          bestScore: Number(parsed.bestScore) || 0
        };
      }
    } catch {
      // ignore
    }
    return {
      matchesPlayed: 0,
      wins: 0,
      totalKills: 0,
      totalHits: 0,
      totalThrows: 0,
      bestScore: 0
    };
  }

  public recordCareerStats(stats: MatchStats): CareerStats {
    const cur = this.getCareerStats();
    const updated: CareerStats = {
      matchesPlayed: cur.matchesPlayed + 1,
      wins: cur.wins + (stats.result === 'victory' ? 1 : 0),
      totalKills: cur.totalKills + stats.kills,
      totalHits: cur.totalHits + stats.hits,
      totalThrows: cur.totalThrows + stats.throws,
      bestScore: Math.max(cur.bestScore, stats.score)
    };
    try {
      localStorage.setItem(STORAGE_CAREER_KEY, JSON.stringify(updated));
    } catch {
      // ignore
    }
    return updated;
  }

  private getLocalFallbackScores(): LeaderboardEntry[] {
    try {
      const raw = localStorage.getItem(STORAGE_LOCAL_SCORES_KEY);
      if (!raw) return [];
      const arr = JSON.parse(raw);
      return Array.isArray(arr) ? arr : [];
    } catch {
      return [];
    }
  }

  private saveLocalFallbackScore(entry: LeaderboardEntry): void {
    try {
      const list = this.getLocalFallbackScores();
      list.push(entry);
      list.sort((a, b) => b.score - a.score);
      localStorage.setItem(STORAGE_LOCAL_SCORES_KEY, JSON.stringify(list.slice(0, 25)));
    } catch {
      // ignore
    }
  }

  public async waitForFirestore(timeoutMs: number = 4500): Promise<boolean> {
    const started = Date.now();
    while (Date.now() - started < timeoutMs) {
      if (window.db && window.fsOps) return true;
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    return Boolean(window.db && window.fsOps);
  }

  public async submitScore(
    rawName: string,
    stats: MatchStats
  ): Promise<{ ok: boolean; source: 'firebase' | 'local'; id?: string; error?: string }> {
    const playerName = this.savePlayerName(rawName) || 'Сніговик';
    const entry: LeaderboardEntry = {
      playerName,
      score: Math.max(0, Math.round(stats.score)),
      kills: Math.max(0, Math.round(stats.kills)),
      deaths: Math.max(0, Math.round(stats.deaths)),
      hits: Math.max(0, Math.round(stats.hits)),
      throws: Math.max(0, Math.round(stats.throws)),
      accuracy: Math.max(0, Math.min(100, Math.round(stats.accuracy))),
      durationSec: Math.max(0, Math.round(stats.durationSec)),
      mode: stats.mode,
      difficulty: stats.difficulty,
      result: stats.result,
      createdAt: Date.now()
    };

    const ready = await this.waitForFirestore();
    if (!ready || !window.db || !window.fsOps) {
      this.saveLocalFallbackScore(entry);
      return {
        ok: true,
        source: 'local',
        error: 'Firebase недоступний — збережено локально.'
      };
    }

    try {
      const { collection, addDoc } = window.fsOps;
      const colRef = collection(window.db, COLLECTION_NAME);
      const docRef = await addDoc(colRef, entry as unknown as Record<string, unknown>);
      this.saveLocalFallbackScore({ ...entry, id: docRef.id });
      return { ok: true, source: 'firebase', id: docRef.id };
    } catch (err) {
      console.error('Firestore submitScore error:', err);
      this.saveLocalFallbackScore(entry);
      return {
        ok: false,
        source: 'local',
        error: err instanceof Error ? err.message : 'Помилка запису в Firebase'
      };
    }
  }

  public async fetchTopScores(
    maxCount: number = 25
  ): Promise<{ entries: LeaderboardEntry[]; source: 'firebase' | 'local'; error?: string }> {
    const ready = await this.waitForFirestore();
    if (!ready || !window.db || !window.fsOps) {
      return {
        entries: this.getLocalFallbackScores().slice(0, maxCount),
        source: 'local',
        error: 'Немає зʼєднання з Firebase (показано локальні рекорди).'
      };
    }

    try {
      const { collection, query, orderBy, limit, getDocs } = window.fsOps;
      const colRef = collection(window.db, COLLECTION_NAME);
      const q = query(colRef, orderBy('score', 'desc'), limit(maxCount));
      const snap = await getDocs(q);
      const entries: LeaderboardEntry[] = [];
      snap.forEach((doc) => {
        const d = doc.data();
        entries.push({
          id: doc.id,
          playerName: String(d.playerName || 'Сніговик'),
          score: Number(d.score) || 0,
          kills: Number(d.kills) || 0,
          deaths: Number(d.deaths) || 0,
          hits: Number(d.hits) || 0,
          throws: Number(d.throws) || 0,
          accuracy: Number(d.accuracy) || 0,
          durationSec: Number(d.durationSec) || 0,
          mode: String(d.mode || 'solo'),
          difficulty: String(d.difficulty || 'normal'),
          result: String(d.result || 'session'),
          createdAt: Number(d.createdAt) || 0
        });
      });
      return { entries, source: 'firebase' };
    } catch (err) {
      console.error('Firestore fetchTopScores error:', err);
      return {
        entries: this.getLocalFallbackScores().slice(0, maxCount),
        source: 'local',
        error: err instanceof Error ? err.message : 'Помилка читання з Firebase'
      };
    }
  }

  public static formatDuration(sec: number): string {
    const s = Math.max(0, Math.floor(sec));
    const mins = Math.floor(s / 60);
    const rem = s % 60;
    return `${mins.toString().padStart(2, '0')}:${rem.toString().padStart(2, '0')}`;
  }

  public static formatModeLabel(mode: string): string {
    switch (mode) {
      case 'solo': return '❄️ Класика';
      case 'duel': return '⚔️ Duel';
      case 'team': return '👥 Team';
      case 'horde': return '🌊 Horde';
      case 'defense_line': return '💣 Defense';
      case 'trench_warfare': return '🪖 Окопи';
      default: return mode;
    }
  }
}
