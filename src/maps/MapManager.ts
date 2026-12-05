// === MAP MANAGER ===
// Defines 4 distinct battlefields with unique surfaces, ice friction, and wind mechanics

import { MapDefinition } from '../types';

export const MAPS: MapDefinition[] = [
  {
    id: 0,
    name: 'Snowy Meadow',
    nameUk: 'Сніговий луг',
    surface: 'normal',
    bgTop: '#E3EEF8',
    bgBottom: '#F4F9FD',
    windSpeed: 0,
    hasIce: false,
    obstacles: [
      { id: 1, type: 'snowbank', x: 245, y: 155, w: 84, h: 52, maxHp: 3 },
      { id: 2, type: 'snowbank', x: 245, y: 392, w: 84, h: 52, maxHp: 3 },
      { id: 3, type: 'snowbank', x: 471, y: 155, w: 84, h: 52, maxHp: 3 },
      { id: 4, type: 'snowbank', x: 471, y: 392, w: 84, h: 52, maxHp: 3 },
      { id: 5, type: 'snowbank', x: 358, y: 274, w: 84, h: 52, maxHp: 3 },
      { id: 6, type: 'pinetree', x: 400, y: 118, r: 30 },
      { id: 7, type: 'pinetree', x: 400, y: 492, r: 30 },
      { id: 8, type: 'pinetree', x: 48, y: 120, r: 26 },
      { id: 9, type: 'pinetree', x: 48, y: 485, r: 26 },
      { id: 10, type: 'pinetree', x: 752, y: 120, r: 26 },
      { id: 11, type: 'pinetree', x: 752, y: 485, r: 26 }
    ]
  },
  {
    id: 1,
    name: 'Frozen Ice Lake',
    nameUk: 'Льодове озеро',
    surface: 'ice',
    bgTop: '#c8e5fc',
    bgBottom: '#e2f2ff',
    windSpeed: 0,
    hasIce: true,
    iceBounds: { cx: 400, cy: 300, rx: 195, ry: 160 },
    obstacles: [
      { id: 1, type: 'snowbank', x: 150, y: 150, w: 90, h: 50, maxHp: 3 },
      { id: 2, type: 'snowbank', x: 150, y: 400, w: 90, h: 50, maxHp: 3 },
      { id: 3, type: 'snowbank', x: 560, y: 150, w: 90, h: 50, maxHp: 3 },
      { id: 4, type: 'snowbank', x: 560, y: 400, w: 90, h: 50, maxHp: 3 },
      { id: 5, type: 'pinetree', x: 260, y: 300, r: 26 },
      { id: 6, type: 'pinetree', x: 540, y: 300, r: 26 },
      { id: 7, type: 'pinetree', x: 400, y: 90, r: 28 },
      { id: 8, type: 'pinetree', x: 400, y: 510, r: 28 }
    ]
  },
  {
    id: 2,
    name: 'Pine Fortress',
    nameUk: 'Соснова фортеця',
    surface: 'normal',
    bgTop: '#d0e5d5',
    bgBottom: '#eaf4ee',
    windSpeed: 0,
    hasIce: false,
    obstacles: [
      { id: 1, type: 'wall', x: 260, y: 180, w: 30, h: 110, maxHp: 5 },
      { id: 2, type: 'wall', x: 260, y: 310, w: 30, h: 110, maxHp: 5 },
      { id: 3, type: 'wall', x: 510, y: 180, w: 30, h: 110, maxHp: 5 },
      { id: 4, type: 'wall', x: 510, y: 310, w: 30, h: 110, maxHp: 5 },
      { id: 5, type: 'snowbank', x: 355, y: 220, w: 90, h: 50, maxHp: 3 },
      { id: 6, type: 'snowbank', x: 355, y: 330, w: 90, h: 50, maxHp: 3 },
      { id: 7, type: 'pinetree', x: 190, y: 140, r: 28 },
      { id: 8, type: 'pinetree', x: 190, y: 460, r: 28 },
      { id: 9, type: 'pinetree', x: 610, y: 140, r: 28 },
      { id: 10, type: 'pinetree', x: 610, y: 460, r: 28 },
      { id: 11, type: 'pinetree', x: 400, y: 530, r: 32 }
    ]
  },
  {
    id: 3,
    name: 'Blizzard Ridge',
    nameUk: 'Метель на хребті',
    surface: 'blizzard',
    bgTop: '#b6cee5',
    bgBottom: '#d0e4f4',
    windSpeed: 55, // 55 px/s rightward wind gust
    hasIce: false,
    obstacles: [
      { id: 1, type: 'rock', x: 250, y: 190, w: 60, h: 90, maxHp: -1 },
      { id: 2, type: 'rock', x: 250, y: 320, w: 60, h: 90, maxHp: -1 },
      { id: 3, type: 'rock', x: 490, y: 190, w: 60, h: 90, maxHp: -1 },
      { id: 4, type: 'rock', x: 490, y: 320, w: 60, h: 90, maxHp: -1 },
      { id: 5, type: 'snowbank', x: 355, y: 150, w: 90, h: 50, maxHp: 3 },
      { id: 6, type: 'snowbank', x: 355, y: 400, w: 90, h: 50, maxHp: 3 },
      { id: 7, type: 'pinetree', x: 160, y: 300, r: 28 },
      { id: 8, type: 'pinetree', x: 640, y: 300, r: 28 }
    ]
  },
  {
    id: 4,
    name: 'The Defense Line',
    nameUk: 'Траншейна лінія оборони',
    surface: 'normal',
    bgTop: '#c8e2f8',
    bgBottom: '#e5f3fc',
    windSpeed: 0,
    hasIce: false,
    obstacles: [
      // Player Backline Fortifications (Red Base, x ~ 115)
      { id: 1, type: 'wall', x: 110, y: 140, w: 26, h: 120, maxHp: 6 },
      { id: 2, type: 'wall', x: 110, y: 340, w: 26, h: 120, maxHp: 6 },
      { id: 3, type: 'pinetree', x: 50, y: 130, r: 28 },
      { id: 4, type: 'pinetree', x: 50, y: 470, r: 28 },

      // Allied Trenches & Snowbanks (Line 1: x ~ 230-260)
      { id: 5, type: 'snowbank', x: 230, y: 150, w: 90, h: 52, maxHp: 4 },
      { id: 6, type: 'snowbank', x: 230, y: 398, w: 90, h: 52, maxHp: 4 },
      { id: 7, type: 'rock', x: 220, y: 265, w: 55, h: 70, maxHp: -1 },

      // No Man's Land (Center: x ~ 350-450)
      { id: 8, type: 'snowbank', x: 355, y: 175, w: 90, h: 50, maxHp: 3 },
      { id: 9, type: 'snowbank', x: 355, y: 375, w: 90, h: 50, maxHp: 3 },
      { id: 10, type: 'pinetree', x: 400, y: 275, r: 28 },

      // Enemy Trenches & Snowbanks (Line 2: x ~ 530-570)
      { id: 11, type: 'snowbank', x: 480, y: 150, w: 90, h: 52, maxHp: 4 },
      { id: 12, type: 'snowbank', x: 480, y: 398, w: 90, h: 52, maxHp: 4 },
      { id: 13, type: 'rock', x: 525, y: 265, w: 55, h: 70, maxHp: -1 },

      // Enemy Backline Fortifications (Green Base, x ~ 664)
      { id: 14, type: 'wall', x: 664, y: 140, w: 26, h: 120, maxHp: 6 },
      { id: 15, type: 'wall', x: 664, y: 340, w: 26, h: 120, maxHp: 6 },
      { id: 16, type: 'pinetree', x: 750, y: 130, r: 28 },
      { id: 17, type: 'pinetree', x: 750, y: 470, r: 28 }
    ]
  },
  {
    id: 5,
    name: 'Trench Warfare',
    nameUk: 'Снігова окопна війна',
    surface: 'normal',
    bgTop: '#E3EEF8',
    bgBottom: '#F4F9FD',
    windSpeed: 0,
    hasIce: false,
    obstacles: [
      { id: 1, type: 'pinetree', x: 60, y: 110, r: 28 },
      { id: 2, type: 'pinetree', x: 60, y: 490, r: 28 },
      { id: 3, type: 'snowbank', x: 345, y: 190, w: 75, h: 45, maxHp: 3 },
      { id: 4, type: 'snowbank', x: 420, y: 380, w: 75, h: 45, maxHp: 3 },
      { id: 5, type: 'rock', x: 385, y: 280, w: 50, h: 60, maxHp: -1 },
      { id: 6, type: 'pinetree', x: 740, y: 110, r: 28 },
      { id: 7, type: 'pinetree', x: 740, y: 490, r: 28 }
    ]
  }
];
