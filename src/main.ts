// === GAME APPLICATION BOOTSTRAP ===
// Connects UI controls (Difficulty Selector, Mode Selector, P2P Room Management) with Game Engine

import { Game } from './core/Game';
import { LeaderboardEntry, LeaderboardService, MatchStats } from './network/LeaderboardService';
import { AIDifficulty, BattleSizePreset, CoopLobbyPlayer, CoopStyle, GameMode } from './types';
import './style.css';

function initHolidaySnowflakes(): void {
  const container = document.getElementById('winterSnowflakes');
  if (!container || container.childElementCount > 0) return;

  const frag = document.createDocumentFragment();
  const count = 44;
  for (let i = 0; i < count; i++) {
    const flake = document.createElement('span');
    flake.className = 'snow-dot';
    // Deterministic pseudo-random distribution for even, natural snowfall across the full viewport
    const seed1 = ((i * 73 + 19) % 97) / 97;
    const seed2 = ((i * 41 + 11) % 89) / 89;
    const seed3 = ((i * 29 + 7) % 83) / 83;
    const leftPct = (i / count) * 100 + (seed1 - 0.5) * 2.2;
    const sizePx = (2 + seed2 * 4).toFixed(1); // 2px to 6px
    const opacity = (0.38 + seed3 * 0.54).toFixed(2); // 0.38 to 0.92
    const duration = (9.5 + seed1 * 9.5).toFixed(2); // 9.5s to 19.0s
    const delay = (-seed2 * 18).toFixed(2);
    const sway = ((i % 2 === 0 ? 1 : -1) * (14 + seed3 * 28)).toFixed(1);

    flake.style.left = `${Math.max(0.5, Math.min(99.5, leftPct)).toFixed(2)}%`;
    flake.style.setProperty('--size', `${sizePx}px`);
    flake.style.setProperty('--op', opacity);
    flake.style.setProperty('--dur', `${duration}s`);
    flake.style.setProperty('--delay', `${delay}s`);
    flake.style.setProperty('--sway', `${sway}px`);
    frag.appendChild(flake);
  }
  container.appendChild(frag);
}

function bootstrapGame(): void {
  initHolidaySnowflakes();

  const canvas = document.getElementById('gameCanvas') as HTMLCanvasElement;
  if (!canvas) {
    console.error('Canvas element #gameCanvas not found');
    return;
  }

  const game = new Game(canvas);

  // 1. Difficulty Selector
  const difficultySelect = document.getElementById('difficultySelect') as HTMLSelectElement | null;
  if (difficultySelect) {
    difficultySelect.value = game.difficulty;
    difficultySelect.addEventListener('change', () => {
      const diff = difficultySelect.value as AIDifficulty;
      game.setDifficulty(diff);
    });
  }

  // 1b. Battle Size Selector (Classic 3v3, Platoon 10v10, Custom up to 60 active units)
  const battleSizeSelect = document.getElementById('battleSizeSelect') as HTMLSelectElement | null;
  const customSquadBar = document.getElementById('customSquadBar');
  const alliesSlider = document.getElementById('alliesCountSlider') as HTMLInputElement | null;
  const enemiesSlider = document.getElementById('enemiesCountSlider') as HTMLInputElement | null;
  const alliesValEl = document.getElementById('alliesCountVal');
  const enemiesValEl = document.getElementById('enemiesCountVal');
  const btnApplyCustomSquad = document.getElementById('btnApplyCustomSquad');

  if (battleSizeSelect) {
    battleSizeSelect.value = game.battleSizePreset;
    battleSizeSelect.addEventListener('change', () => {
      const preset = battleSizeSelect.value as BattleSizePreset;
      if (customSquadBar) {
        customSquadBar.classList.toggle('hidden', preset !== 'custom');
      }
      if (preset === 'custom') {
        const a = parseInt(alliesSlider?.value || '10', 10) || 10;
        const e = parseInt(enemiesSlider?.value || '15', 10) || 15;
        game.setBattleSize('custom', a, e);
      } else {
        game.setBattleSize(preset);
      }
    });
  }

  if (alliesSlider && alliesValEl) {
    alliesSlider.addEventListener('input', () => {
      alliesValEl.textContent = alliesSlider.value;
    });
  }
  if (enemiesSlider && enemiesValEl) {
    enemiesSlider.addEventListener('input', () => {
      enemiesValEl.textContent = enemiesSlider.value;
    });
  }
  if (btnApplyCustomSquad) {
    btnApplyCustomSquad.addEventListener('click', () => {
      const a = parseInt(alliesSlider?.value || '10', 10) || 10;
      const e = parseInt(enemiesSlider?.value || '15', 10) || 15;
      game.setBattleSize('custom', a, e);
      closeModeModal();
    });
  }

  // 2. Frosted-Glass Mode Selection Modal & P2P Co-op Modal
  const modeModal = document.getElementById('modeModal');
  const btnOpenModeModal = document.getElementById('btnOpenModeModal');
  const btnCloseModeModal = document.getElementById('btnCloseModeModal');
  const p2pModal = document.getElementById('p2pModal');
  const btnOpenP2PModal = document.getElementById('btnOpenP2PModal');
  const btnCloseP2PModal = document.getElementById('btnCloseP2PModal');
  const btnCoopOpenP2P = document.getElementById('btnCoopOpenP2P');
  const coopBotCountSelect = document.getElementById('coopBotCountSelect') as HTMLSelectElement | null;
  const coopStyleSelect = document.getElementById('coopStyleSelect') as HTMLSelectElement | null;
  const p2pPlayersList = document.getElementById('p2pPlayersList');
  const modeCardButtons = Array.from(document.querySelectorAll<HTMLButtonElement>('.mode-card[data-card-mode]'));
  const extraModeChips = Array.from(document.querySelectorAll<HTMLButtonElement>('.extra-mode-chip[data-extra-mode]'));
  const p2pModeBtns = Array.from(document.querySelectorAll<HTMLButtonElement>('.p2p-mode-btn[data-p2p-mode]'));
  const modeSelect = document.getElementById('modeSelect') as HTMLSelectElement | null;

  const openModeModal = (): void => {
    p2pModal?.classList.add('hidden');
    modeModal?.classList.remove('hidden');
  };
  const closeModeModal = (): void => {
    modeModal?.classList.add('hidden');
  };
  const openP2PModal = (): void => {
    modeModal?.classList.add('hidden');
    p2pModal?.classList.remove('hidden');
    renderP2PRoster(game.getLobbyPlayers());
  };
  const closeP2PModal = (): void => {
    p2pModal?.classList.add('hidden');
  };

  if (btnOpenModeModal) {
    btnOpenModeModal.addEventListener('click', (e) => {
      e.stopPropagation();
      openModeModal();
    });
  }
  if (btnCloseModeModal) btnCloseModeModal.addEventListener('click', closeModeModal);
  if (modeModal) {
    modeModal.addEventListener('click', (e) => {
      if (e.target === modeModal) closeModeModal();
    });
  }

  if (btnOpenP2PModal) {
    btnOpenP2PModal.addEventListener('click', (e) => {
      e.stopPropagation();
      openP2PModal();
    });
  }
  if (btnCloseP2PModal) btnCloseP2PModal.addEventListener('click', closeP2PModal);
  if (p2pModal) {
    p2pModal.addEventListener('click', (e) => {
      if (e.target === p2pModal) closeP2PModal();
    });
  }
  if (btnCoopOpenP2P) {
    btnCoopOpenP2P.addEventListener('click', () => {
      openP2PModal();
    });
  }

  // Co-op Enemy Bot Count & Style Selectors
  const applyCoopSettings = (): void => {
    const cnt = parseInt(coopBotCountSelect?.value || '10', 10) || 10;
    const style = (coopStyleSelect?.value || 'squad') as CoopStyle;
    game.setCoopConfig(cnt, style);
  };
  coopBotCountSelect?.addEventListener('change', applyCoopSettings);
  coopStyleSelect?.addEventListener('change', applyCoopSettings);

  for (const cardBtn of modeCardButtons) {
    cardBtn.addEventListener('click', () => {
      const target = cardBtn.dataset.cardMode;
      if (!target) return;
      if (target === 'custom') {
        if (customSquadBar) customSquadBar.classList.remove('hidden');
        const a = parseInt(alliesSlider?.value || '10', 10) || 10;
        const e = parseInt(enemiesSlider?.value || '15', 10) || 15;
        game.setBattleSize('custom', a, e);
      } else if (target === 'solo') {
        if (customSquadBar) customSquadBar.classList.add('hidden');
        game.battleSizePreset = 'classic';
        game.setMode('solo');
        closeModeModal();
      } else if (target === 'coop2' || target === 'coop3') {
        if (customSquadBar) customSquadBar.classList.add('hidden');
        game.setMode(target as GameMode);
      } else {
        if (customSquadBar) customSquadBar.classList.add('hidden');
        game.setMode(target as GameMode);
        closeModeModal();
      }
    });
  }

  for (const chip of extraModeChips) {
    chip.addEventListener('click', () => {
      const target = chip.dataset.extraMode as GameMode | undefined;
      if (!target) return;
      if (customSquadBar) customSquadBar.classList.add('hidden');
      game.setMode(target);
      closeModeModal();
    });
  }

  for (const btn of p2pModeBtns) {
    btn.addEventListener('click', () => {
      const target = btn.dataset.p2pMode as GameMode | undefined;
      if (!target) return;
      game.setMode(target);
      p2pModeBtns.forEach(b => b.classList.toggle('active', b === btn));
    });
  }

  const renderP2PRoster = (players: CoopLobbyPlayer[]): void => {
    if (!p2pPlayersList) return;
    const list = players.length > 0
      ? players
      : [{ slot: 1 as const, peerId: 'host', nick: game.localPlayerNick, team: 'player' as const, unitId: null, ready: game.hostReady }];
    p2pPlayersList.innerHTML = '';
    for (const p of list) {
      const li = document.createElement('li');
      li.className = 'p2p-player-row';
      const dot = document.createElement('span');
      dot.className = `p2p-slot-dot slot-${p.slot}`;
      dot.textContent = `P${p.slot}`;
      const nameSpan = document.createElement('span');
      nameSpan.className = 'p2p-player-name';
      nameSpan.textContent = `${p.nick}${p.slot === 1 ? ' (Хост)' : ''}`;
      const teamSpan = document.createElement('span');
      teamSpan.className = 'p2p-player-team';
      teamSpan.textContent = `${p.team === 'player' ? '🔴 Червоні' : '🟢 Зелені'}${p.ready ? ' ✅' : ''}`;
      li.append(dot, nameSpan, teamSpan);
      p2pPlayersList.appendChild(li);
    }
    p2pModeBtns.forEach(b => b.classList.toggle('active', b.dataset.p2pMode === game.mode));
  };

  game.onLobbyPlayersChange = (players) => {
    renderP2PRoster(players);
  };
  renderP2PRoster(game.getLobbyPlayers());

  // 3. Map Selector
  const mapSelect = document.getElementById('mapSelect') as HTMLSelectElement | null;
  if (mapSelect) {
    mapSelect.value = game.currentMapId.toString();
    mapSelect.addEventListener('change', () => {
      const mapId = parseInt(mapSelect.value, 10) || 0;
      game.setMap(mapId);
    });
  }

  // 3. P2P Multiplayer Room Elements
  const btnCreateRoom = document.getElementById('btnCreateRoom');
  const btnJoinRoom   = document.getElementById('btnJoinRoom');
  const joinCodeInput = document.getElementById('joinCodeInput') as HTMLInputElement | null;
  const roomBadgeCont = document.getElementById('roomBadgeContainer');
  const roomCodeBadge = document.getElementById('roomCodeBadge');
  const roomStatusTxt = document.getElementById('roomStatusText');
  const btnCopyCode   = document.getElementById('btnCopyCode');
  const btnLeaveRoom  = document.getElementById('btnLeaveRoom');

  if (btnCreateRoom) {
    btnCreateRoom.addEventListener('click', () => {
      btnCreateRoom.textContent = '⏳ Creating...';
      game.network.createRoom((code) => {
        btnCreateRoom.textContent = '➕ Create P2P Room';
        if (roomBadgeCont && roomCodeBadge && roomStatusTxt) {
          roomBadgeCont.classList.remove('hidden');
          roomCodeBadge.textContent = code;
          roomStatusTxt.textContent = 'Share code with friend!';
          roomStatusTxt.style.color = '#3b82f6';
        }
      });
    });
  }

  if (btnJoinRoom && joinCodeInput) {
    btnJoinRoom.addEventListener('click', () => {
      const code = joinCodeInput.value.trim().toUpperCase();
      if (!code) {
        alert('Please enter a 5-character room code');
        return;
      }
      btnJoinRoom.textContent = '⏳...';
      game.network.joinRoom(code, () => {
        btnJoinRoom.textContent = 'Join';
        if (roomBadgeCont && roomCodeBadge && roomStatusTxt) {
          roomBadgeCont.classList.remove('hidden');
          roomCodeBadge.textContent = code;
          roomStatusTxt.textContent = 'Connected to Host!';
          roomStatusTxt.style.color = '#059669';
        }
        if (modeSelect) modeSelect.disabled = true;
        if (difficultySelect) difficultySelect.disabled = true;
        if (mapSelect) mapSelect.disabled = true;
      });
    });
  }

  if (btnCopyCode) {
    btnCopyCode.addEventListener('click', () => {
      const code = roomCodeBadge?.textContent;
      if (code && code !== '------') {
        navigator.clipboard.writeText(code).then(() => {
          const orig = btnCopyCode.textContent;
          btnCopyCode.textContent = '✓ Copied!';
          setTimeout(() => { btnCopyCode.textContent = orig; }, 1200);
        }).catch(() => {});
      }
    });
  }

  if (btnLeaveRoom) {
    btnLeaveRoom.addEventListener('click', () => {
      game.network.disconnect();
      if (roomBadgeCont) roomBadgeCont.classList.add('hidden');
      if (modeSelect) modeSelect.disabled = false;
      if (difficultySelect) difficultySelect.disabled = false;
      if (mapSelect) mapSelect.disabled = false;
      game.setMode('solo');
    });
  }

  game.network.onError = (err) => {
    alert(err);
    if (btnCreateRoom) btnCreateRoom.textContent = '➕ Create P2P Room';
    if (btnJoinRoom) btnJoinRoom.textContent = 'Join';
  };

  game.network.onConnected = (role) => {
    if (roomStatusTxt) {
      roomStatusTxt.textContent = role === 'host' ? 'Friend connected! Ready!' : 'Connected to Host!';
      roomStatusTxt.style.color = '#059669';
    }
  };

  game.network.onDisconnected = () => {
    if (roomStatusTxt) {
      roomStatusTxt.textContent = 'Player disconnected.';
      roomStatusTxt.style.color = '#dc2626';
    }
  };

  // 4. Sound Toggle
  const soundBtn = document.getElementById('soundBtn');
  if (soundBtn) {
    soundBtn.addEventListener('click', () => {
      const isMuted = game.sound.toggleMute();
      soundBtn.textContent = isMuted ? '🔇' : '🔊';
    });
  }

  // 5. Reset Battle Button
  const restartBtn = document.getElementById('restartBtn');
  if (restartBtn) {
    restartBtn.addEventListener('click', () => {
      if (game.network.isConnected && !game.network.isHost) {
        game.network.send({ type: 'RESTART_MATCH' });
        return;
      }
      game.resetGame();
      if (game.network.isConnected && game.network.isHost) {
        game.network.send({ type: 'RESTART_MATCH' });
      }
    });
  }

  // 6. Status Banner Play Again
  const bannerActionBtn = document.getElementById('bannerActionBtn');
  if (bannerActionBtn) {
    bannerActionBtn.addEventListener('click', () => {
      if (game.network.isConnected && !game.network.isHost) {
        game.network.send({ type: 'RESTART_MATCH' });
        return;
      }
      game.resetGame();
      if (game.network.isConnected && game.network.isHost) {
        game.network.send({ type: 'RESTART_MATCH' });
      }
    });
  }

  // 7. Manual Cannon Control Button
  const btnCannonControl = document.getElementById('btnCannonControl');
  if (btnCannonControl) {
    btnCannonControl.addEventListener('click', () => {
      game.toggleCannonControl();
    });
  }

  // 7b. Placement Phase "Готовий!" (Ready!) Button
  const btnReady = document.getElementById('btnReady');
  if (btnReady) {
    btnReady.addEventListener('click', (e) => {
      e.stopPropagation();
      game.confirmReady();
    });
  }

  // 7c. Singleplayer Pause Button & Frosted Pause Modal (Solo / Bot Matches Only)
  const btnPause = document.getElementById('btnPause');
  const btnPauseResume = document.getElementById('btnPauseResume');
  const btnPauseRestart = document.getElementById('btnPauseRestart');
  const btnPauseMenu = document.getElementById('btnPauseMenu');

  if (btnPause) {
    btnPause.addEventListener('click', (e) => {
      e.stopPropagation();
      game.togglePause();
    });
  }
  if (btnPauseResume) {
    btnPauseResume.addEventListener('click', (e) => {
      e.stopPropagation();
      game.setPaused(false);
    });
  }
  if (btnPauseRestart) {
    btnPauseRestart.addEventListener('click', (e) => {
      e.stopPropagation();
      game.setPaused(false);
      game.resetGame();
    });
  }
  if (btnPauseMenu) {
    btnPauseMenu.addEventListener('click', (e) => {
      e.stopPropagation();
      game.returnToMainMenu();
      openModeModal();
    });
  }

  // 7d. Mobile Touch Controls (Auto-Detected on Touch Devices or Small Screens)
  initMobileTouchControls(game);

  // 8. Ukrainian Rules Glassmorphism Modal (non-blocking; canvas loop keeps running)
  const btnRules = document.getElementById('btnRules');
  const rulesModal = document.getElementById('rulesModal');
  const btnCloseRules = document.getElementById('btnCloseRules');

  const openRulesModal = (): void => {
    rulesModal?.classList.remove('hidden');
  };
  const closeRulesModal = (): void => {
    rulesModal?.classList.add('hidden');
  };

  if (btnRules && rulesModal) {
    btnRules.addEventListener('click', (e) => {
      e.stopPropagation();
      openRulesModal();
    });
  }

  if (btnCloseRules) {
    btnCloseRules.addEventListener('click', closeRulesModal);
  }

  if (rulesModal) {
    rulesModal.addEventListener('click', (e) => {
      if (e.target === rulesModal) {
        closeRulesModal();
      }
    });
  }

  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      if (modeModal && !modeModal.classList.contains('hidden')) {
        closeModeModal();
      }
      if (p2pModal && !p2pModal.classList.contains('hidden')) {
        closeP2PModal();
      }
      if (rulesModal && !rulesModal.classList.contains('hidden')) {
        closeRulesModal();
      }
      if (leaderboardModal && !leaderboardModal.classList.contains('hidden')) {
        closeLeaderboardModal();
      }
    }
  });

  // 9. Firebase Firestore Global Leaderboard & Match Stats Modal
  const leaderboard = new LeaderboardService();
  const btnLeaderboard = document.getElementById('btnLeaderboard');
  const leaderboardModal = document.getElementById('leaderboardModal');
  const btnCloseLeaderboard = document.getElementById('btnCloseLeaderboard');
  const btnRefreshLeaderboard = document.getElementById('btnRefreshLeaderboard');
  const lbTableBody = document.getElementById('lbTableBody');
  const lbPlayerNameInput = document.getElementById('lbPlayerNameInput') as HTMLInputElement | null;
  const btnSubmitCurrentScore = document.getElementById('btnSubmitCurrentScore') as HTMLButtonElement | null;
  const lbSubmitStatus = document.getElementById('lbSubmitStatus');
  const lbFilterRow = document.getElementById('lbFilterRow');

  // Live current match stat elements
  const statLiveScore = document.getElementById('statLiveScore');
  const statLiveKills = document.getElementById('statLiveKills');
  const statLiveAcc = document.getElementById('statLiveAcc');
  const statLiveTime = document.getElementById('statLiveTime');

  // Career profile elements
  const profMatches = document.getElementById('profMatches');
  const profWins = document.getElementById('profWins');
  const profKills = document.getElementById('profKills');
  const profBest = document.getElementById('profBest');

  // End-of-match status banner stats & submit elements
  const bannerStats = document.getElementById('bannerStats');
  const bannerNameInput = document.getElementById('bannerNameInput') as HTMLInputElement | null;
  const btnBannerSaveScore = document.getElementById('btnBannerSaveScore') as HTMLButtonElement | null;
  const bannerSaveStatus = document.getElementById('bannerSaveStatus');
  const hudPlayerNick = document.getElementById('hudPlayerNick');

  let cachedEntries: LeaderboardEntry[] = [];
  let activeModeFilter: string = 'all';
  let lastEndedMatchStats: MatchStats | null = null;

  const updateHudNick = (name: string): void => {
    const label = name.trim() || 'Сніговик';
    if (hudPlayerNick) hudPlayerNick.textContent = `👤 ${label}`;
    game.setLocalNickname(label);
  };

  const savedName = leaderboard.getSavedPlayerName();
  if (lbPlayerNameInput && savedName) lbPlayerNameInput.value = savedName;
  if (bannerNameInput && savedName) bannerNameInput.value = savedName;
  updateHudNick(savedName);

  if (hudPlayerNick) {
    hudPlayerNick.addEventListener('click', (e) => {
      e.stopPropagation();
      openLeaderboardModal();
      setTimeout(() => lbPlayerNameInput?.focus(), 60);
    });
  }

  const escapeHtml = (text: string): string =>
    text
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');

  const refreshCareerUI = (): void => {
    const career = leaderboard.getCareerStats();
    if (profMatches) profMatches.textContent = String(career.matchesPlayed);
    if (profWins) profWins.textContent = String(career.wins);
    if (profKills) profKills.textContent = String(career.totalKills);
    if (profBest) profBest.textContent = String(career.bestScore);
  };

  const refreshLiveStatsUI = (): void => {
    const live = game.getMatchStats('session');
    if (statLiveScore) statLiveScore.textContent = String(live.score);
    if (statLiveKills) statLiveKills.textContent = String(live.kills);
    if (statLiveAcc) statLiveAcc.textContent = `${live.accuracy}%`;
    if (statLiveTime) statLiveTime.textContent = LeaderboardService.formatDuration(live.durationSec);
  };

  const renderLeaderboardTable = (): void => {
    if (!lbTableBody) return;
    const filtered =
      activeModeFilter === 'all'
        ? cachedEntries
        : cachedEntries.filter((e) => e.mode === activeModeFilter);

    if (filtered.length === 0) {
      lbTableBody.innerHTML =
        '<tr><td colspan="6" class="lb-empty">Ще немає записів у цьому режимі. Будь першим!</td></tr>';
      return;
    }

    lbTableBody.innerHTML = filtered
      .slice(0, 10)
      .map((entry, idx) => {
        const rankIcon = idx === 0 ? '🥇' : idx === 1 ? '🥈' : idx === 2 ? '🥉' : `${idx + 1}`;
        const rowClass = idx < 3 ? `lb-row-top-${idx + 1}` : '';
        return `
          <tr class="${rowClass}">
            <td class="lb-rank">${rankIcon}</td>
            <td class="lb-name">${escapeHtml(entry.playerName)}</td>
            <td class="lb-score">${entry.kills}</td>
            <td>${LeaderboardService.formatDuration(entry.timeSeconds)}</td>
            <td>${entry.score}</td>
            <td class="lb-mode">${LeaderboardService.formatModeLabel(entry.mode)}</td>
          </tr>
        `;
      })
      .join('');
  };

  const loadLeaderboard = async (): Promise<void> => {
    if (lbTableBody) {
      lbTableBody.innerHTML =
        '<tr><td colspan="6" class="lb-empty">⏳ Завантаження ТОП-10 з Firebase...</td></tr>';
    }
    const res = await leaderboard.fetchTopScores(10);
    cachedEntries = res.entries;
    renderLeaderboardTable();
    if (res.error && lbSubmitStatus) {
      lbSubmitStatus.textContent = res.error;
      lbSubmitStatus.className = 'lb-status-msg warn';
    }
  };

  const openLeaderboardModal = (): void => {
    refreshLiveStatsUI();
    refreshCareerUI();
    if (lbSubmitStatus) {
      lbSubmitStatus.textContent = '';
      lbSubmitStatus.className = 'lb-status-msg';
    }
    leaderboardModal?.classList.remove('hidden');
    void loadLeaderboard();
  };

  const closeLeaderboardModal = (): void => {
    leaderboardModal?.classList.add('hidden');
  };

  if (btnLeaderboard && leaderboardModal) {
    btnLeaderboard.addEventListener('click', (e) => {
      e.stopPropagation();
      openLeaderboardModal();
    });
  }

  if (btnCloseLeaderboard) {
    btnCloseLeaderboard.addEventListener('click', closeLeaderboardModal);
  }

  if (btnRefreshLeaderboard) {
    btnRefreshLeaderboard.addEventListener('click', () => {
      refreshLiveStatsUI();
      refreshCareerUI();
      void loadLeaderboard();
    });
  }

  if (leaderboardModal) {
    leaderboardModal.addEventListener('click', (e) => {
      if (e.target === leaderboardModal) {
        closeLeaderboardModal();
      }
    });
  }

  if (lbFilterRow) {
    lbFilterRow.addEventListener('click', (e) => {
      const target = (e.target as HTMLElement).closest('.lb-filter-btn') as HTMLElement | null;
      if (!target) return;
      activeModeFilter = target.dataset.mode || 'all';
      lbFilterRow.querySelectorAll('.lb-filter-btn').forEach((btn) => btn.classList.remove('active'));
      target.classList.add('active');
      renderLeaderboardTable();
    });
  }

  // Save current live battle score from Leaderboard Modal (works even in endless Classic mode!)
  if (btnSubmitCurrentScore) {
    btnSubmitCurrentScore.addEventListener('click', async () => {
      const name = lbPlayerNameInput?.value.trim() || leaderboard.getSavedPlayerName() || 'Сніговик';
      const stats = game.getMatchStats('session');
      if (stats.score <= 0 && stats.kills <= 0 && stats.hits <= 0) {
        if (lbSubmitStatus) {
          lbSubmitStatus.textContent = 'Спочатку набери хоча б кілька очок у бою!';
          lbSubmitStatus.className = 'lb-status-msg warn';
        }
        return;
      }

      btnSubmitCurrentScore.disabled = true;
      btnSubmitCurrentScore.textContent = '⏳ Збереження...';
      if (bannerNameInput) bannerNameInput.value = name;
      updateHudNick(name);

      leaderboard.recordCareerStats(stats);
      refreshCareerUI();
      const result = await leaderboard.saveScore(name, stats);

      btnSubmitCurrentScore.disabled = false;
      btnSubmitCurrentScore.textContent = '💾 Зберегти бій';

      if (lbSubmitStatus) {
        if (!result.qualified) {
          lbSubmitStatus.textContent = result.error || 'Гарна спроба! Твій результат не увійшов до ТОП-10';
          lbSubmitStatus.className = 'lb-status-msg warn';
        } else if (result.source === 'firebase' && result.ok) {
          lbSubmitStatus.textContent = `✅ Результат (${stats.kills} КО / ${LeaderboardService.formatDuration(stats.durationSec)}) у ТОП-10 Firebase!`;
          lbSubmitStatus.className = 'lb-status-msg ok';
        } else {
          lbSubmitStatus.textContent = result.error || 'Збережено локально.';
          lbSubmitStatus.className = 'lb-status-msg warn';
        }
      }
      await loadLeaderboard();
    });
  }

  // Automatic match-end stats summary in Victory/Defeat Status Banner + Firebase save button
  game.onMatchEnd = (victory, stats) => {
    lastEndedMatchStats = stats;
    leaderboard.recordCareerStats(stats);
    refreshCareerUI();

    const myTeam = game.getLocalTeam();
    const winnerLabel = (victory ? myTeam : (myTeam === 'player' ? 'enemy' : 'player')) === 'player'
      ? '🔴 Червоні'
      : '🟢 Зелені';

    if (bannerStats) {
      bannerStats.innerHTML = `
        <span>🏆 Переможець: <b>${winnerLabel}</b></span>
        <span>⏱️ Час: <b>${LeaderboardService.formatDuration(stats.durationSec)}</b></span>
        <span>🎯 Влучань: <b>${stats.hits}</b></span>
        <span>💥 Нокаутів: <b>${stats.kills}</b></span>
        <span>⭐ Очки: <b>${stats.score}</b></span>
      `;
    }
    if (bannerSaveStatus) {
      bannerSaveStatus.textContent = '';
      bannerSaveStatus.className = 'lb-status-msg';
    }
    if (btnBannerSaveScore) {
      btnBannerSaveScore.disabled = false;
      btnBannerSaveScore.textContent = '🏆 Зберегти рекорд';
    }
  };

  if (btnBannerSaveScore) {
    btnBannerSaveScore.addEventListener('click', async () => {
      const stats = lastEndedMatchStats || game.getMatchStats('session');
      const name = bannerNameInput?.value.trim() || leaderboard.getSavedPlayerName() || 'Сніговик';
      if (lbPlayerNameInput) lbPlayerNameInput.value = name;
      updateHudNick(name);

      btnBannerSaveScore.disabled = true;
      btnBannerSaveScore.textContent = '⏳...';

      const result = await leaderboard.saveScore(name, stats);
      if (bannerSaveStatus) {
        if (!result.qualified) {
          bannerSaveStatus.textContent = result.error || 'Гарна спроба! Твій результат не увійшов до ТОП-10';
          bannerSaveStatus.className = 'lb-status-msg warn';
          btnBannerSaveScore.disabled = false;
          btnBannerSaveScore.textContent = '🏆 Зберегти рекорд';
        } else if (result.source === 'firebase' && result.ok) {
          bannerSaveStatus.textContent = '✅ Збережено в ТОП-10 Firebase!';
          bannerSaveStatus.className = 'lb-status-msg ok';
          btnBannerSaveScore.textContent = '✓ У ТОП-10';
        } else {
          bannerSaveStatus.textContent = result.error || 'Збережено локально.';
          bannerSaveStatus.className = 'lb-status-msg warn';
          btnBannerSaveScore.disabled = false;
          btnBannerSaveScore.textContent = '🏆 Зберегти рекорд';
        }
      }
    });
  }
}

function initMobileTouchControls(game: Game): void {
  const overlay = document.getElementById('mobileTouchControls');
  const joyZone = document.getElementById('touchJoystickZone');
  const joyBase = document.getElementById('touchJoystickBase');
  const joyKnob = document.getElementById('touchJoystickKnob');
  const btnQuickThrow = document.getElementById('touchQuickThrow');
  const btnLobThrow = document.getElementById('touchLobThrow');
  const btnShield = document.getElementById('touchShieldBtn');
  const btnWall = document.getElementById('touchWallBtn');
  const btnBoulder = document.getElementById('touchBoulderBtn');
  const btnIce = document.getElementById('touchIceBtn');
  const btnReserve = document.getElementById('touchReserveBtn');

  if (!overlay) return;

  const detectTouchOrMobile = (): boolean => {
    const hasTouch = 'ontouchstart' in window || navigator.maxTouchPoints > 0;
    const isCoarse = typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches;
    const isSmallScreen = window.innerWidth <= 900;
    return hasTouch || isCoarse || isSmallScreen;
  };

  const syncVisibility = (): void => {
    const enabled = detectTouchOrMobile();
    overlay.classList.toggle('hidden', !enabled);
    document.body.classList.toggle('touch-device', enabled);
  };

  syncVisibility();
  window.addEventListener('resize', syncVisibility);

  // === LEFT: 360° VIRTUAL MOVEMENT JOYSTICK ===
  let joyTouchId: number | null = null;
  let joyCenterX = 0;
  let joyCenterY = 0;
  const maxRadius = 38;

  const updateJoystick = (clientX: number, clientY: number): void => {
    const dx = clientX - joyCenterX;
    const dy = clientY - joyCenterY;
    const dist = Math.hypot(dx, dy);
    const clamped = Math.min(maxRadius, dist);
    const angle = Math.atan2(dy, dx);
    const kx = dist > 0.01 ? Math.cos(angle) * clamped : 0;
    const ky = dist > 0.01 ? Math.sin(angle) * clamped : 0;

    if (joyKnob) {
      joyKnob.style.transform = `translate3d(${kx.toFixed(1)}px, ${ky.toFixed(1)}px, 0)`;
    }
    game.input.setVirtualMove(kx / maxRadius, ky / maxRadius);
  };

  const resetJoystick = (): void => {
    joyTouchId = null;
    joyBase?.classList.remove('active');
    if (joyKnob) {
      joyKnob.style.transform = 'translate3d(0px, 0px, 0)';
    }
    game.input.setVirtualMove(0, 0);
  };

  if (joyZone && joyBase) {
    joyZone.addEventListener('touchstart', (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (joyTouchId !== null) return;
      const t = e.changedTouches[0];
      if (!t) return;
      joyTouchId = t.identifier;
      const rect = joyBase.getBoundingClientRect();
      joyCenterX = rect.left + rect.width / 2;
      joyCenterY = rect.top + rect.height / 2;
      joyBase.classList.add('active');
      updateJoystick(t.clientX, t.clientY);
    }, { passive: false });

    joyZone.addEventListener('touchmove', (e) => {
      if (joyTouchId === null) return;
      e.preventDefault();
      e.stopPropagation();
      for (let i = 0; i < e.changedTouches.length; i++) {
        const t = e.changedTouches[i];
        if (t.identifier === joyTouchId) {
          updateJoystick(t.clientX, t.clientY);
          break;
        }
      }
    }, { passive: false });

    const endJoy = (e: TouchEvent) => {
      if (joyTouchId === null) return;
      for (let i = 0; i < e.changedTouches.length; i++) {
        if (e.changedTouches[i].identifier === joyTouchId) {
          e.preventDefault();
          e.stopPropagation();
          resetJoystick();
          break;
        }
      }
    };
    joyZone.addEventListener('touchend', endJoy, { passive: false });
    joyZone.addEventListener('touchcancel', endJoy, { passive: false });
  }

  // === RIGHT: QUICK THROW (TAP — LMB EQUIVALENT) ===
  if (btnQuickThrow) {
    btnQuickThrow.addEventListener('touchstart', (e) => {
      e.preventDefault();
      e.stopPropagation();
      btnQuickThrow.classList.add('pressed');
      if (game.matchPhase === 'placement') {
        game.confirmReady();
        return;
      }
      const aim = game.getTouchAimTarget();
      game.input.triggerVirtualQuickThrow(aim);
    }, { passive: false });
    const endQuick = (e: TouchEvent) => {
      e.preventDefault();
      e.stopPropagation();
      btnQuickThrow.classList.remove('pressed');
    };
    btnQuickThrow.addEventListener('touchend', endQuick, { passive: false });
    btnQuickThrow.addEventListener('touchcancel', endQuick, { passive: false });
  }

  // === RIGHT: HIGH-ARC MORTAR LOB (HOLD & AIM — RMB EQUIVALENT) ===
  if (btnLobThrow) {
    let lobTouchId: number | null = null;
    let lobStartX = 0;
    let lobStartY = 0;
    let lobBaseAim = { x: 640, y: 360 };

    btnLobThrow.addEventListener('touchstart', (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (lobTouchId !== null) return;
      const t = e.changedTouches[0];
      if (!t) return;
      lobTouchId = t.identifier;
      lobStartX = t.clientX;
      lobStartY = t.clientY;
      lobBaseAim = game.getTouchAimTarget();
      btnLobThrow.classList.add('pressed');
      game.input.startVirtualLobAim(lobBaseAim);
    }, { passive: false });

    btnLobThrow.addEventListener('touchmove', (e) => {
      if (lobTouchId === null) return;
      e.preventDefault();
      e.stopPropagation();
      for (let i = 0; i < e.changedTouches.length; i++) {
        const t = e.changedTouches[i];
        if (t.identifier === lobTouchId) {
          const dx = (t.clientX - lobStartX) * 3.4;
          const dy = (t.clientY - lobStartY) * 3.4;
          const aimX = Math.max(24, Math.min(game.width - 24, lobBaseAim.x + dx));
          const aimY = Math.max(24, Math.min(game.height - 24, lobBaseAim.y + dy));
          game.input.updateVirtualLobAim({ x: aimX, y: aimY });
          break;
        }
      }
    }, { passive: false });

    const endLob = (e: TouchEvent) => {
      if (lobTouchId === null) return;
      for (let i = 0; i < e.changedTouches.length; i++) {
        if (e.changedTouches[i].identifier === lobTouchId) {
          e.preventDefault();
          e.stopPropagation();
          lobTouchId = null;
          btnLobThrow.classList.remove('pressed');
          game.input.releaseVirtualLobAim();
          break;
        }
      }
    };
    btnLobThrow.addEventListener('touchend', endLob, { passive: false });
    btnLobThrow.addEventListener('touchcancel', endLob, { passive: false });
  }

  // === RIGHT: ICE / SLED SHIELD (HOLD — SPACEBAR EQUIVALENT) ===
  if (btnShield) {
    let shieldTouchId: number | null = null;
    btnShield.addEventListener('touchstart', (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (shieldTouchId !== null) return;
      const t = e.changedTouches[0];
      if (!t) return;
      shieldTouchId = t.identifier;
      game.input.mousePos = game.getTouchAimTarget();
      game.input.setVirtualShield(true);
      btnShield.classList.add('pressed');
    }, { passive: false });

    const endShield = (e: TouchEvent) => {
      if (shieldTouchId === null) return;
      for (let i = 0; i < e.changedTouches.length; i++) {
        if (e.changedTouches[i].identifier === shieldTouchId) {
          e.preventDefault();
          e.stopPropagation();
          shieldTouchId = null;
          game.input.setVirtualShield(false);
          btnShield.classList.remove('pressed');
          break;
        }
      }
    };
    btnShield.addEventListener('touchend', endShield, { passive: false });
    btnShield.addEventListener('touchcancel', endShield, { passive: false });
  }

  // === RIGHT: SNOW WALL (C), ICE BOULDER (Q), SLIPPERY ICE PATCH (X) ===
  const bindTapAbility = (el: HTMLElement | null, fn: () => void): void => {
    if (!el) return;
    el.addEventListener('touchstart', (e) => {
      e.preventDefault();
      e.stopPropagation();
      el.classList.add('pressed');
      game.input.mousePos = game.getTouchAimTarget();
      fn();
    }, { passive: false });
    const release = (e: TouchEvent) => {
      e.preventDefault();
      e.stopPropagation();
      el.classList.remove('pressed');
    };
    el.addEventListener('touchend', release, { passive: false });
    el.addEventListener('touchcancel', release, { passive: false });
  };

  bindTapAbility(btnWall, () => game.input.onBuildWall?.());
  bindTapAbility(btnBoulder, () => game.input.onIceBoulder?.());
  bindTapAbility(btnIce, () => game.input.onIcePatch?.());
  bindTapAbility(btnReserve, () => game.input.onCallReserve?.());
  if (btnReserve) {
    btnReserve.addEventListener('click', (e) => {
      e.preventDefault();
      game.input.onCallReserve?.();
    });
  }
}

if (document.readyState === 'loading') {
  window.addEventListener('DOMContentLoaded', bootstrapGame);
} else {
  bootstrapGame();
}
