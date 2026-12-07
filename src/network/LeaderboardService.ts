// === FIREBASE FIRESTORE LEADERBOARD & MATCH STATS SERVICE ===
// Hard-capped at TOP-10 global records ordered by kills (desc) and timeSeconds (asc).
// Automatically prunes previous 10th place via deleteDoc when a better record qualifies,
// and avoids unnecessary writes when a run does not beat the 10th record.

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
  timeSeconds: number;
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

export interface SaveScoreResult {
  ok: boolean;
  qualified: boolean;
  source: 'firebase' | 'local';
  id?: string;
  prunedCount?: number;
  error?: string;
}

interface FirestoreOps {
  collection: (db: unknown, path: string, ...pathSegments: string[]) => unknown;
  addDoc: (colRef: unknown, data: Record<string, unknown>) => Promise<{ id: string }>;
  query: (colRef: unknown, ...constraints: unknown[]) => unknown;
  orderBy: (fieldPath: string, directionStr?: 'asc' | 'desc') => unknown;
  limit: (n: number) => unknown;
  getDocs: (q: unknown) => Promise<{
    forEach: (cb: (docSnap: { id: string; data: () => Record<string, unknown> }) => void) => void;
  }>;
  deleteDoc: (docRef: unknown) => Promise<void>;
  doc: (db: unknown, path: string, ...pathSegments: string[]) => unknown;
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
const TOP_LIMIT = 10;

export function compareLeaderboardEntries(a: LeaderboardEntry, b: LeaderboardEntry): number {
  if (b.kills !== a.kills) return b.kills - a.kills;               // Higher kills first
  if (a.timeSeconds !== b.timeSeconds) return a.timeSeconds - b.timeSeconds; // Faster time first
  return b.score - a.score;
}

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
      if (!Array.isArray(arr)) return [];
      return arr
        .map((d: Record<string, unknown>) => this.normalizeDoc(String(d.id || ''), d))
        .sort(compareLeaderboardEntries)
        .slice(0, TOP_LIMIT);
    } catch {
      return [];
    }
  }

  private saveLocalFallbackScore(entry: LeaderboardEntry): boolean {
    try {
      const list = this.getLocalFallbackScores();
      if (list.length >= TOP_LIMIT) {
        const tenth = list[TOP_LIMIT - 1];
        if (!this.beatsEntry(entry, tenth)) {
          return false;
        }
      }
      list.push(entry);
      list.sort(compareLeaderboardEntries);
      localStorage.setItem(STORAGE_LOCAL_SCORES_KEY, JSON.stringify(list.slice(0, TOP_LIMIT)));
      return true;
    } catch {
      return false;
    }
  }

  private normalizeDoc(id: string, d: Record<string, unknown>): LeaderboardEntry {
    const timeSec =
      d.timeSeconds !== undefined
        ? Number(d.timeSeconds) || 0
        : Number(d.durationSec) || 0;
    return {
      id,
      playerName: String(d.playerName || 'Сніговик'),
      score: Number(d.score) || 0,
      kills: Number(d.kills) || 0,
      deaths: Number(d.deaths) || 0,
      hits: Number(d.hits) || 0,
      throws: Number(d.throws) || 0,
      accuracy: Number(d.accuracy) || 0,
      timeSeconds: timeSec,
      durationSec: timeSec,
      mode: String(d.mode || 'solo'),
      difficulty: String(d.difficulty || 'normal'),
      result: String(d.result || 'session'),
      createdAt: Number(d.createdAt) || 0
    };
  }

  /**
   * Returns true if candidate beats existing 10th-place record:
   * higher kills, or equal kills with faster timeSeconds.
   */
  public beatsEntry(candidate: LeaderboardEntry, target: LeaderboardEntry): boolean {
    if (candidate.kills > target.kills) return true;
    if (candidate.kills === target.kills && candidate.timeSeconds < target.timeSeconds) return true;
    return false;
  }

  public async waitForFirestore(timeoutMs: number = 4500): Promise<boolean> {
    const started = Date.now();
    while (Date.now() - started < timeoutMs) {
      if (window.db && window.fsOps) return true;
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    return Boolean(window.db && window.fsOps);
  }

  /**
   * Queries current top leaderboard records ordered by kills (desc) and timeSeconds (asc).
   * Falls back cleanly to collection scan if composite index is not yet created in Firestore.
   */
  private async fetchRawFirestoreEntries(maxLimit: number = TOP_LIMIT): Promise<LeaderboardEntry[]> {
    if (!window.db || !window.fsOps) return [];
    const { collection, query, orderBy, limit, getDocs } = window.fsOps;
    const colRef = collection(window.db, COLLECTION_NAME);

    let snap;
    try {
      const q = query(colRef, orderBy('kills', 'desc'), orderBy('timeSeconds', 'asc'), limit(maxLimit));
      snap = await getDocs(q);
    } catch {
      // Fallback when composite index (kills desc, timeSeconds asc) is not created yet
      snap = await getDocs(colRef);
    }

    const entries: LeaderboardEntry[] = [];
    snap.forEach((docSnap) => {
      entries.push(this.normalizeDoc(docSnap.id, docSnap.data()));
    });
    entries.sort(compareLeaderboardEntries);
    return entries;
  }

  /**
   * Hard-Capped TOP-10 Firestore saveScore:
   * 1. Fetches current top 10 ordered by kills (desc) and timeSeconds (asc).
   * 2. If < 10 docs -> inserts directly.
   * 3. If >= 10 docs -> checks if candidate beats 10th place (more kills, or equal kills & faster time).
   *    - Qualifies: adds new doc + deletes previous 10th place (and any overflow docs) via deleteDoc.
   *    - Doesn't qualify: notifies player without writing unnecessary documents.
   */
  public async saveScore(rawName: string, stats: MatchStats): Promise<SaveScoreResult> {
    const playerName = this.savePlayerName(rawName) || 'Сніговик';
    const timeSec = Math.max(1, Math.round(stats.durationSec));
    const entry: LeaderboardEntry = {
      playerName,
      score: Math.max(0, Math.round(stats.score)),
      kills: Math.max(0, Math.round(stats.kills)),
      deaths: Math.max(0, Math.round(stats.deaths)),
      hits: Math.max(0, Math.round(stats.hits)),
      throws: Math.max(0, Math.round(stats.throws)),
      accuracy: Math.max(0, Math.min(100, Math.round(stats.accuracy))),
      timeSeconds: timeSec,
      durationSec: timeSec,
      mode: stats.mode,
      difficulty: stats.difficulty,
      result: stats.result,
      createdAt: Date.now()
    };

    const ready = await this.waitForFirestore();
    if (!ready || !window.db || !window.fsOps) {
      const qualified = this.saveLocalFallbackScore(entry);
      if (!qualified) {
        return {
          ok: false,
          qualified: false,
          source: 'local',
          error: 'Гарна спроба! Твій результат не увійшов до ТОП-10'
        };
      }
      return {
        ok: true,
        qualified: true,
        source: 'local',
        error: 'Firebase недоступний — збережено в локальний ТОП-10.'
      };
    }

    try {
      const { collection, addDoc, deleteDoc, doc } = window.fsOps;
      const colRef = collection(window.db, COLLECTION_NAME);

      // 1. Fetch existing records ordered by kills (desc) & timeSeconds (asc)
      const existing = await this.fetchRawFirestoreEntries(25);

      // 2. If fewer than 10 documents -> insert directly
      if (existing.length < TOP_LIMIT) {
        const docRef = await addDoc(colRef, entry as unknown as Record<string, unknown>);
        this.saveLocalFallbackScore({ ...entry, id: docRef.id });
        return { ok: true, qualified: true, source: 'firebase', id: docRef.id, prunedCount: 0 };
      }

      // 3. Already >= 10 documents -> compare against the 10th record
      const tenth = existing[TOP_LIMIT - 1];
      if (!this.beatsEntry(entry, tenth)) {
        return {
          ok: false,
          qualified: false,
          source: 'firebase',
          error: 'Гарна спроба! Твій результат не увійшов до ТОП-10'
        };
      }

      // Qualifies! Insert new record and delete previous 10th place (plus any extra docs beyond Top 10)
      const docRef = await addDoc(colRef, entry as unknown as Record<string, unknown>);
      const toDelete = existing.slice(TOP_LIMIT - 1);
      let prunedCount = 0;
      for (const oldEntry of toDelete) {
        if (oldEntry.id) {
          try {
            await deleteDoc(doc(window.db, COLLECTION_NAME, oldEntry.id));
            prunedCount++;
          } catch (delErr) {
            console.warn('Firestore prune deleteDoc warning:', delErr);
          }
        }
      }

      this.saveLocalFallbackScore({ ...entry, id: docRef.id });
      return { ok: true, qualified: true, source: 'firebase', id: docRef.id, prunedCount };
    } catch (err) {
      console.error('Firestore saveScore error:', err);
      const qualified = this.saveLocalFallbackScore(entry);
      return {
        ok: false,
        qualified,
        source: 'local',
        error: err instanceof Error ? err.message : 'Помилка запису в Firebase'
      };
    }
  }

  /** Backward-compatible alias */
  public async submitScore(rawName: string, stats: MatchStats): Promise<SaveScoreResult> {
    return this.saveScore(rawName, stats);
  }

  public async fetchTopScores(
    maxCount: number = TOP_LIMIT
  ): Promise<{ entries: LeaderboardEntry[]; source: 'firebase' | 'local'; error?: string }> {
    const cap = Math.min(TOP_LIMIT, maxCount);
    const ready = await this.waitForFirestore();
    if (!ready || !window.db || !window.fsOps) {
      return {
        entries: this.getLocalFallbackScores().slice(0, cap),
        source: 'local',
        error: 'Немає зʼєднання з Firebase (показано локальний ТОП-10).'
      };
    }

    try {
      const entries = (await this.fetchRawFirestoreEntries(cap)).slice(0, cap);
      return { entries, source: 'firebase' };
    } catch (err) {
      console.error('Firestore fetchTopScores error:', err);
      return {
        entries: this.getLocalFallbackScores().slice(0, cap),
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
