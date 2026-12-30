/** Takes out of a text what must not leave the phone: addresses, ids, game codes. */
import { CODE_ALPHABET, CODE_LENGTH } from '../net/code.ts';

/** A whole address is cut down to the script's name and the place in it. */
function address(url: string): string {
  const script = /\/([\w.-]+\.(?:m?js|tsx?))(?:[?#][^:]*)?(:\d+(?::\d+)?)?$/.exec(url);
  return script ? `${script[1]}${script[2] ?? ''}` : '[url]';
}

const RULES: [RegExp, string | ((match: string) => string)][] = [
  [/\b(?:https?|wss?|blob|file|data):[^\s'"<>()]+/gi, address],
  // Join links without their address, and whatever else follows a hash or a query.
  [/#\/[^\s'"<>()]*/g, '#…'],
  [/\/join\/[^\s'"<>()/?#]+/gi, '/join/*'],
  [/\?[\w-]+=[^\s'"<>()]*/g, '?…'],
  [/candidate:[^\n'"]*/gi, '[candidate]'],
  [/gravity-web-(?:g-)?[A-Za-z0-9]+/g, '[peer]'],
  [/\b[\w-]+\.local\b/g, '[host]'],
  [/\b(?:\d{1,3}\.){3}\d{1,3}\b/g, '[ip]'],
  [/\b(?:[0-9a-f]{1,4}:){4,}[0-9a-f:]*|\b[0-9a-f]{0,4}(?::[0-9a-f]{0,4})*::[0-9a-f:]*/gi, '[ip]'],
  // Anything that reads as a game code.
  [new RegExp(`\\b[${CODE_ALPHABET}]{${CODE_LENGTH}}\\b`, 'g'), '*****'],
];

export function scrub(text: string): string {
  return RULES.reduce(
    (out, [find, put]) =>
      typeof put === 'string' ? out.replace(find, put) : out.replace(find, put),
    text,
  );
}
