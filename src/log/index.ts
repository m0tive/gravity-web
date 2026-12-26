/** The one log of this page. */
import { createLog } from './core.ts';
import { takeTouches } from './touch.ts';

/** What was being pressed goes with these. */
const WITH_TOUCHES =
  /^(beat|route|visibility|pagehide|error|unhandled|render|uncaught|contextlost|webglcontextlost|left|back|match screen|solo)/;

export const log = createLog({
  context: (kind) => {
    const touch = WITH_TOUCHES.test(kind) && takeTouches();
    return touch ? { touch } : undefined;
  },
});
export const { note, noteLater } = log;
