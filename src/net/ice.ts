/**
 * The one list of connection servers. STUN only: it tells a phone its public address so that two
 * phones can connect straight to each other. It is passed to PeerJS explicitly, because PeerJS's own
 * default adds a relay of theirs.
 *
 * A relay (TURN) would be added here, as a further entry with `urls`, `username` and `credential`.
 */
export const ICE_SERVERS: RTCIceServer[] = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun.cloudflare.com:3478' },
];
