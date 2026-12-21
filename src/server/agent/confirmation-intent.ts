const REFUSAL_PATTERNS: RegExp[] = [
  /^\s*(no|nope|nah|nahi)\b/i,
  /\b(don'?t\s+order|do\s+not\s+order|cancel|stop|wait|never\s*mind|mat\s+kar|nahi\s+chahiye)\b/i,
];

const CART_EDIT_PATTERNS: RegExp[] = [
  /\b(swap|replace|remove|delete|instead|change\s+to|make\s+it\s+(?:\d+|one|two|three|four|five|six|seven|eight|nine|ten)\b|add\s+one\s+more|add\s+another)\b/i,
];

const AFFIRMATIVE_PATTERN =
  /\b(yes|yeah|yep|yup|confirm|confirmed|go\s+ahead|place\s+(it|the\s+order|order)|proceed|order\s+it|do\s+it|ok|okay|sure|sounds\s+good|haan|ha|kar\s+do|order\s+kar\s+do|theek\s+hai)\b/i;

export function isExplicitOrderConfirmation(text: string): boolean {
  const normalized = text.trim().toLowerCase();
  if (!normalized) {
    return false;
  }

  if (REFUSAL_PATTERNS.some((pattern) => pattern.test(normalized))) {
    return false;
  }

  if (CART_EDIT_PATTERNS.some((pattern) => pattern.test(normalized))) {
    return false;
  }

  return AFFIRMATIVE_PATTERN.test(normalized);
}
