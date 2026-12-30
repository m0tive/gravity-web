/**
 * The Content-Security-Policy of the built page. The dev server goes without: it needs inline
 * scripts. So can a build that puts everything into one file: `CSP=off npm run build`.
 */
import type { Plugin } from 'vite';

/**
 * `default-src` also covers workers, fonts, media and the manifest. `frame-ancestors` would be
 * ignored in a meta tag, and browsers don't hold WebRTC to `connect-src`.
 */
export const POLICY = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self'",
  // The page's icon and the menu art in the style sheet.
  "img-src 'self' data:",
  // PeerJS's matchmaking server.
  "connect-src 'self' https://0.peerjs.com wss://0.peerjs.com",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'none'",
].join('; ');

/** A policy only holds for what comes after it, so it goes right behind the charset. */
const CHARSET = '<meta charset="UTF-8" />';

export function contentSecurityPolicy(): Plugin {
  return {
    name: 'content-security-policy',
    apply: (_, env) => env.command === 'build' && process.env.CSP !== 'off',
    transformIndexHtml(html) {
      if (!html.includes(CHARSET)) throw new Error(`index.html has lost ${CHARSET}`);
      const meta = `<meta http-equiv="Content-Security-Policy" content="${POLICY}" />`;
      return html.replace(CHARSET, `${CHARSET}\n    ${meta}`);
    },
  };
}
