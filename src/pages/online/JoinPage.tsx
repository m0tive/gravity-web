import { useParams } from 'react-router';
import { parseCode } from '../../net/code.ts';
import CodeEntry from './CodeEntry.tsx';
import { createRoom, roomIs, type Intent } from './currentRoom.ts';
import Gate from './Gate.tsx';
import RoomView from './RoomView.tsx';
import { useHold, useRoomState } from './useRoom.ts';

/** `#/join/CODE`: what a join link or the QR opens. */
export default function JoinPage() {
  const { code: typed = '' } = useParams();
  const state = useRoomState();
  useHold();
  const code = parseCode(typed);
  if (!code) return <CodeEntry key={typed} bad={typed} />;
  const intent: Intent = { kind: 'join', code };
  if (!state || !roomIs(intent)) {
    return <Gate title="Join a game" go="Join" code={code} run={() => createRoom(intent)} />;
  }
  return <RoomView state={state} />;
}
