// === GAME APPLICATION BOOTSTRAP ===
// Connects UI controls (Difficulty Selector, Mode Selector, P2P Room Management) with Game Engine

import { Game } from './core/Game';
import { AIDifficulty, GameMode } from './types';
import './style.css';

function bootstrapGame(): void {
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

  // 2. Mode Selector
  const modeSelect = document.getElementById('modeSelect') as HTMLSelectElement | null;
  if (modeSelect) {
    modeSelect.value = game.mode;
    modeSelect.addEventListener('change', () => {
      const mode = modeSelect.value as GameMode;
      game.setMode(mode);
    });
  }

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
    if (e.key === 'Escape' && rulesModal && !rulesModal.classList.contains('hidden')) {
      closeRulesModal();
    }
  });
}

if (document.readyState === 'loading') {
  window.addEventListener('DOMContentLoaded', bootstrapGame);
} else {
  bootstrapGame();
}
