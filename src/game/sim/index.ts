export { digCircle, materialAt } from './terrain.ts';
export { createWorld, leaveShip } from './world.ts';
export { stepWorld } from './step.ts';
export {
  applyWorld,
  encodeWorld,
  hashWorld,
  restoreState,
  saveState,
  startRecording,
  type SavedState,
  type WorldData,
} from './snapshot.ts';
