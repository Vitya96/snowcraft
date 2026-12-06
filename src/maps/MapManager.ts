// === MAP MANAGER (1280 x 720 EXPANDED BATTLEFIELDS) ===
// All obstacles are generously spaced (>= 70px clearance, > 2.3x unit hitbox width)
// so fighters never snag in choke points, with center (640, 360) reserved for the Animated Christmas Tree.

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
      // Generously spaced igloos in No Man's Land (center 640,360 clear for Christmas Tree)
      { id: 1, type: 'snowbank', x: 375, y: 155, w: 92, h: 56, maxHp: 3 },
      { id: 2, type: 'snowbank', x: 375, y: 505, w: 92, h: 56, maxHp: 3 },
      { id: 3, type: 'snowbank', x: 813, y: 155, w: 92, h: 56, maxHp: 3 },
      { id: 4, type: 'snowbank', x: 813, y: 505, w: 92, h: 56, maxHp: 3 },
      // Outer snowy pine trees
      { id: 6, type: 'pinetree', x: 640, y: 108, r: 30 },
      { id: 7, type: 'pinetree', x: 640, y: 615, r: 30 },
      { id: 8, type: 'pinetree', x: 56,  y: 120, r: 26 },
      { id: 9, type: 'pinetree', x: 56,  y: 600, r: 26 },
      { id: 10, type: 'pinetree', x: 1224, y: 120, r: 26 },
      { id: 11, type: 'pinetree', x: 1224, y: 600, r: 26 }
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
    iceBounds: { cx: 640, cy: 360, rx: 280, ry: 205 },
    obstacles: [
      { id: 1, type: 'snowbank', x: 295, y: 160, w: 92, h: 54, maxHp: 3 },
      { id: 2, type: 'snowbank', x: 295, y: 505, w: 92, h: 54, maxHp: 3 },
      { id: 3, type: 'snowbank', x: 893, y: 160, w: 92, h: 54, maxHp: 3 },
      { id: 4, type: 'snowbank', x: 893, y: 505, w: 92, h: 54, maxHp: 3 },
      { id: 5, type: 'pinetree', x: 430, y: 360, r: 28 },
      { id: 6, type: 'pinetree', x: 850, y: 360, r: 28 },
      { id: 7, type: 'pinetree', x: 640, y: 92,  r: 28 },
      { id: 8, type: 'pinetree', x: 640, y: 628, r: 28 }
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
      { id: 1, type: 'wall', x: 390, y: 145, w: 30, h: 120, maxHp: 5 },
      { id: 2, type: 'wall', x: 390, y: 455, w: 30, h: 120, maxHp: 5 },
      { id: 3, type: 'wall', x: 860, y: 145, w: 30, h: 120, maxHp: 5 },
      { id: 4, type: 'wall', x: 860, y: 455, w: 30, h: 120, maxHp: 5 },
      { id: 5, type: 'snowbank', x: 594, y: 160, w: 92, h: 52, maxHp: 3 },
      { id: 6, type: 'snowbank', x: 594, y: 508, w: 92, h: 52, maxHp: 3 },
      { id: 7, type: 'pinetree', x: 290, y: 140, r: 28 },
      { id: 8, type: 'pinetree', x: 290, y: 580, r: 28 },
      { id: 9, type: 'pinetree', x: 990, y: 140, r: 28 },
      { id: 10, type: 'pinetree', x: 990, y: 580, r: 28 }
    ]
  },
  {
    id: 3,
    name: 'Blizzard Ridge',
    nameUk: 'Метель на хребті',
    surface: 'blizzard',
    bgTop: '#b6cee5',
    bgBottom: '#d0e4f4',
    windSpeed: 65,
    hasIce: false,
    obstacles: [
      { id: 1, type: 'rock', x: 390, y: 165, w: 64, h: 86, maxHp: -1 },
      { id: 2, type: 'rock', x: 390, y: 465, w: 64, h: 86, maxHp: -1 },
      { id: 3, type: 'rock', x: 826, y: 165, w: 64, h: 86, maxHp: -1 },
      { id: 4, type: 'rock', x: 826, y: 465, w: 64, h: 86, maxHp: -1 },
      { id: 5, type: 'snowbank', x: 594, y: 155, w: 92, h: 54, maxHp: 3 },
      { id: 6, type: 'snowbank', x: 594, y: 510, w: 92, h: 54, maxHp: 3 },
      { id: 7, type: 'pinetree', x: 280, y: 360, r: 28 },
      { id: 8, type: 'pinetree', x: 1000, y: 360, r: 28 }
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
      { id: 1, type: 'wall', x: 165, y: 145, w: 28, h: 130, maxHp: 6 },
      { id: 2, type: 'wall', x: 165, y: 445, w: 28, h: 130, maxHp: 6 },
      { id: 3, type: 'pinetree', x: 74, y: 140, r: 28 },
      { id: 4, type: 'pinetree', x: 74, y: 580, r: 28 },

      { id: 5, type: 'snowbank', x: 360, y: 155, w: 94, h: 54, maxHp: 4 },
      { id: 6, type: 'snowbank', x: 360, y: 510, w: 94, h: 54, maxHp: 4 },
      { id: 7, type: 'rock', x: 350, y: 325, w: 58, h: 72, maxHp: -1 },

      { id: 8, type: 'snowbank', x: 593, y: 160, w: 94, h: 52, maxHp: 3 },
      { id: 9, type: 'snowbank', x: 593, y: 508, w: 94, h: 52, maxHp: 3 },

      { id: 11, type: 'snowbank', x: 826, y: 155, w: 94, h: 54, maxHp: 4 },
      { id: 12, type: 'snowbank', x: 826, y: 510, w: 94, h: 54, maxHp: 4 },
      { id: 13, type: 'rock', x: 872, y: 325, w: 58, h: 72, maxHp: -1 },

      { id: 14, type: 'wall', x: 1087, y: 145, w: 28, h: 130, maxHp: 6 },
      { id: 15, type: 'wall', x: 1087, y: 445, w: 28, h: 130, maxHp: 6 },
      { id: 16, type: 'pinetree', x: 1206, y: 140, r: 28 },
      { id: 17, type: 'pinetree', x: 1206, y: 580, r: 28 }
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
      { id: 1, type: 'pinetree', x: 66, y: 125, r: 28 },
      { id: 2, type: 'pinetree', x: 66, y: 595, r: 28 },
      { id: 3, type: 'snowbank', x: 465, y: 175, w: 88, h: 52, maxHp: 3 },
      { id: 4, type: 'snowbank', x: 727, y: 495, w: 88, h: 52, maxHp: 3 },
      { id: 6, type: 'pinetree', x: 1214, y: 125, r: 28 },
      { id: 7, type: 'pinetree', x: 1214, y: 595, r: 28 }
    ]
  }
];
