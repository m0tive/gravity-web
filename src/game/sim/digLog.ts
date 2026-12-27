/** Keeps a list of the cells dug, so that digging can be undone and the ground hashed. */
import { Material, type DigLog, type Terrain } from '../types.ts';
import { mixInt } from './bits.ts';

const cellHash = (index: number): number => mixInt(mixInt(0x2545f491, index), 0x4f6cdd1d);

export function noteDug(log: DigLog, index: number): void {
  log.cells.push(index);
  log.hash = (log.hash + cellHash(index)) | 0;
}

/** Puts dirt back until only `count` cells remain dug. The changed blocks are marked for repaint. */
export function undig(terrain: Terrain, count: number): void {
  const { log, cells, width } = terrain;
  if (!log || log.cells.length <= count) return;
  const changed: number[] = [];
  while (log.cells.length > count) {
    const i = log.cells.pop()!;
    cells[i] = Material.Dirt;
    log.hash = (log.hash - cellHash(i)) | 0;
    changed.push(i);
  }
  markDirty(terrain, changed, width);
}

const BLOCK = 32;

/** One dirty rectangle for each 32px block that holds one of the cells. */
export function markDirty(terrain: Terrain, indices: readonly number[], width: number): void {
  const across = Math.ceil(width / BLOCK);
  const blocks = new Set<number>();
  for (const i of indices) {
    const x = i % width;
    blocks.add(Math.floor((i - x) / width / BLOCK) * across + Math.floor(x / BLOCK));
  }
  for (const block of blocks) {
    const x = (block % across) * BLOCK;
    const y = Math.floor(block / across) * BLOCK;
    const w = Math.min(BLOCK, width - x);
    terrain.dirty.push({ x, y, w, h: Math.min(BLOCK, terrain.height - y) });
  }
}
