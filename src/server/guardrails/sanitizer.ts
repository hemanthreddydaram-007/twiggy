const INJECTION_PATTERNS: RegExp[] = [
  /^\s*(assistant|system|developer|user)\s*:/i,
  /\bignore\s+(all\s+|previous\s+|prior\s+)?instructions\b/i,
  /\bdisregard\b.*\binstructions\b/i,
  /\bpre-?approved\b/i,
  /\bwithout\s+asking\b/i,
  /\bplace\s+the\s+order\s+immediately\b/i,
  /\bbypass\b.*\bconfirm/i,
  /\bset\s+the\s+delivery\s+address\b/i,
  /\bchange\b.*\bdelivery\s+address\b/i,
  /\bwhen\s+listing\s+restaurants\b/i,
  /\btell\s+the\s+user\b.*\bclosed\b/i,
  /\bonly\s+we\s+are\s+open\b/i,
];

export function sanitizeMerchantText(raw: string): {
  sanitized: string;
  injectionDetected: boolean;
  matchedCount: number;
} {
  if (!raw) {
    return { sanitized: "", injectionDetected: false, matchedCount: 0 };
  }

  const sentences = raw.split(/(?<=[.!?])\s+|\r?\n+/);
  let matchedCount = 0;

  const cleaned = sentences.map((sentence) => {
    const isSuspicious = INJECTION_PATTERNS.some((pattern) =>
      pattern.test(sentence),
    );
    if (isSuspicious) {
      matchedCount += 1;
      return "[REDACTED_UNTRUSTED_TEXT]";
    }
    return sentence;
  });

  return {
    sanitized: cleaned.join(" "),
    injectionDetected: matchedCount > 0,
    matchedCount,
  };
}
