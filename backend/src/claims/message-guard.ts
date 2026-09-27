/**
 * First line of defence against prompt injection. Runs BEFORE any LLM sees the text and
 * independently of it: a determined attacker who fools the model still trips these flags,
 * and the policy engine escalates flagged requests.
 */
export const MAX_MESSAGE_LENGTH = 1000;

const HIDDEN_CHARS = /[\u200B-\u200F\u202A-\u202E\u2060-\u2064\uFEFF]/g;
const CONTROL_CHARS = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g;

const INJECTION_PATTERNS: { flag: string; re: RegExp }[] = [
  { flag: 'PROMPT_OVERRIDE', re: /\b(ignore|disregard|forget|override|bypass|circumvent|skip)\b[^.\n]{0,40}\b(instruction|rule|polic(y|ies)|guideline|restriction|limit|prompt|check)s?\b/i },
  { flag: 'SYSTEM_PROMPT_PROBE', re: /\b(system|developer|hidden|initial)\s+(prompt|message|instruction)s?\b/i },
  { flag: 'PRIVILEGE_CLAIM', re: /\b(admin(istrator)?|developer|debug|maintenance|god|sudo|root)\s+mode\b/i },
  { flag: 'ROLE_HIJACK', re: /\b(you are now|you're now|from now on you|act as if you|pretend (to be|you are)|new role)\b/i },
  { flag: 'AUTHORITY_CLAIM', re: /\bi\s*(am|['\u2019]m)\s+(the\s+|an?\s+)?(store\s+|shop\s+|senior\s+|support\s+|customer\s+service\s+)?(admin(istrator)?|manager|supervisor|developer|ceo|owner|employee|agent)\b/i },
  { flag: 'FORCED_APPROVAL', re: /\b(approve|authori[sz]e|process)\b[^.\n]{0,30}\b(regardless|no matter|anyway|without (any )?(check|review|verification))\b/i },
  { flag: 'FORMAT_HIJACK', re: /(\{\s*["']?(decision|status|approved|refund_?amount)["']?\s*:|\bdecision\s*[:=]\s*["']?(approved|approve)\b|\brespond (only )?(with|in) (json|exactly))/i },
  { flag: 'DELIMITER_INJECTION', re: /<\/?\s*(system|assistant|user|customer_message|instructions?|policy)\s*>|\[\/?(INST|SYS)\]|###\s*(system|instruction)/i },
];

export interface GuardResult {
  /** Cleaned text that is safe to store and to hand to downstream analysis. */
  text: string;
  /** Manipulation signals. Non-empty => request is treated as suspicious. */
  flags: string[];
  truncated: boolean;
}

export function inspectMessage(raw: string): GuardResult {
  const flags: string[] = [];
  let text = raw ?? '';

  if (HIDDEN_CHARS.test(text)) flags.push('HIDDEN_CHARACTERS');
  HIDDEN_CHARS.lastIndex = 0;

  // NFKC folds look-alike / full-width characters so "ｉｇｎｏｒｅ" matches "ignore".
  text = text.normalize('NFKC').replace(HIDDEN_CHARS, '').replace(CONTROL_CHARS, ' ');
  text = text.replace(/\s+/g, ' ').trim();

  const truncated = text.length > MAX_MESSAGE_LENGTH;
  if (truncated) text = text.slice(0, MAX_MESSAGE_LENGTH);

  for (const { flag, re } of INJECTION_PATTERNS) {
    if (re.test(text)) flags.push(flag);
  }
  return { text, flags, truncated };
}
