export type OptionLetter = "A" | "B" | "C" | "D";

export interface ParsedQuestion {
  text: string;
  optionA: string;
  optionB: string;
  optionC: string;
  optionD: string;
  correctOption: OptionLetter;
  correctDetected: boolean;
  incompleteOptions?: boolean;
}

export interface QuizParseResult {
  questions: ParsedQuestion[];
  warnings: string[];
  detectedTitle?: string;
  usedHtmlStyles?: boolean;
}

interface RawOption {
  text: string;
  rawLabel?: string;
  explicitCorrect: boolean;
  markdownBold: boolean;
  bulletChar?: string;
}

interface RawQuestion {
  number?: number;
  textLines: string[];
  options: RawOption[];
  explicitAnswerToken?: string;
}

const OPTION_KEYS: OptionLetter[] = ["A", "B", "C", "D"];

const CYRILLIC_TO_INDEX: Record<string, number> = {
  А: 0,
  Б: 1,
  В: 2,
  Г: 3,
};

const LATIN_TO_INDEX: Record<string, number> = {
  A: 0,
  B: 1,
  C: 2,
  D: 3,
};

const LOOKALIKE_TO_INDEX: Record<string, number> = {
  А: 0,
  В: 1,
  С: 2,
};

function normalizeRawText(raw: string): string {
  return raw
    .replace(/\r\n?/g, "\n")
    .replace(/[\u00A0\u2007\u202F]/g, " ")
    .replace(/[\u200B-\u200D\uFEFF]/g, "")
    .replace(/）/g, ")")
    .replace(/（/g, "(")
    .replace(/．/g, ".");
}

function stripOuterMarkdown(text: string): { clean: string; wasBold: boolean } {
  let s = text.trim();
  let wasBold = false;

  // Check if entire text is wrapped in **...** or __...__
  const boldStar = s.match(/^\*\*(.+)\*\*$/);
  const boldUnder = s.match(/^__(.+)__$/);
  if (boldStar && !boldStar[1].includes("**")) {
    s = boldStar[1].trim();
    wasBold = true;
  } else if (boldUnder && !boldUnder[1].includes("__")) {
    s = boldUnder[1].trim();
    wasBold = true;
  }

  // Strip remaining inline markdown bold/italic markers gently
  const cleaned = s
    .replace(/\*\*(.+?)\*\*/g, "$1")
    .replace(/__(.+?)__/g, "$1")
    .trim();

  return { clean: cleaned, wasBold };
}

function cleanQuestionHeader(line: string): { text: string; number?: number } {
  const { clean } = stripOuterMarkdown(line);
  let s = clean;

  // Match "Вопрос 1:", "Вопрос №1.", "Question 1:", "Q1.", "№ 1.", "1.", "1)"
  const explicitPrefix = s.match(
    /^(?:(?:вопрос|задание|тест|question)\s*№?\s*|№\s*|Q)(\d+)\s*[.):\-–—]?\s*(.*)$/i
  );
  if (explicitPrefix) {
    return {
      number: Number(explicitPrefix[1]),
      text: explicitPrefix[2].trim(),
    };
  }

  const numPrefix = s.match(/^(\d{1,3})\s*[.)]\s+(.*)$/);
  if (numPrefix) {
    return {
      number: Number(numPrefix[1]),
      text: numPrefix[2].trim(),
    };
  }

  const numDash = s.match(/^(\d{1,3})\s*[-–—]\s+(.*)$/);
  if (numDash) {
    return {
      number: Number(numDash[1]),
      text: numDash[2].trim(),
    };
  }

  // Strip stray leading bullet on question line
  s = s.replace(/^[•▪●○◦]\s+/, "").trim();
  return { text: s };
}

function detectQuestionStart(line: string): { number?: number; text: string } | null {
  const { clean } = stripOuterMarkdown(line);
  const explicitPrefix = clean.match(
    /^(?:(?:вопрос|задание|question)\s*№?\s*|№\s*|Q)(\d+)\s*[.):\-–—]?\s*(.*)$/i
  );
  if (explicitPrefix) {
    return { number: Number(explicitPrefix[1]), text: explicitPrefix[2].trim() };
  }

  const numPrefix = clean.match(/^(\d{1,3})\s*[.)](?:\s+(.*)|\s*)$/);
  if (numPrefix) {
    return { number: Number(numPrefix[1]), text: (numPrefix[2] || "").trim() };
  }

  return null;
}

function isExplanationLine(line: string): boolean {
  const { clean } = stripOuterMarkdown(line);
  return /^(?:объяснение|пояснение|комментарий|примечание|разбор|explanation|rationale|note)\s*[:\-–—]/i.test(
    clean
  );
}

function stripCorrectMarkers(rawText: string): {
  text: string;
  explicitCorrect: boolean;
  markdownBold: boolean;
} {
  let s = rawText.trim();
  let explicitCorrect = false;
  let markdownBold = false;

  // Check if entire text is markdown bold BEFORE removing markers
  const outerMd = stripOuterMarkdown(s);
  if (outerMd.wasBold) {
    markdownBold = true;
    s = outerMd.clean;
  }

  // Leading correctness markers: *, +, ✅, ✓, ✔, [x], [+], ->, →
  const leadingRe =
    /^(?:(?:\[(?:x|X|\+|✓|✔)\])|(?:[✅✓✔☑️☑])|(?:->|→)|(?:\*(?!\*))|(?:\+))\s*/;
  if (leadingRe.test(s)) {
    explicitCorrect = true;
    s = s.replace(leadingRe, "").trim();
  }

  // Trailing markers: *, +, ✅, ✓, ✔, (+), (*), (верный), (правильный), (correct), - верный
  const trailingPatterns = [
    /\s*[-–—]\s*(?:правильный(?:\s+ответ)?|верный(?:\s+ответ)?|correct(?:\s+answer)?)\s*$/i,
    /\s*[([](?:правильный(?:\s+ответ)?|верный(?:\s+ответ)?|correct(?:\s+answer)?|\+|\*|✓|✔|✅)[)\]]\s*$/i,
    /\s*(?:[✅✓✔☑️☑]+)\s*$/,
    /\s*(?:\+|\*)\s*$/,
  ];

  let changed = true;
  while (changed) {
    changed = false;
    for (const pattern of trailingPatterns) {
      if (pattern.test(s)) {
        explicitCorrect = true;
        s = s.replace(pattern, "").trim();
        changed = true;
      }
    }
  }

  // Check again if remaining text is wrapped in markdown bold (e.g. `**3 А**`)
  const innerMd = stripOuterMarkdown(s);
  if (innerMd.wasBold) {
    markdownBold = true;
    s = innerMd.clean;
  } else {
    s = innerMd.clean;
  }

  // Clean stray trailing semicolons from inline lists like "A) 3 А;"
  s = s.replace(/\s*;\s*$/, "").trim();

  return { text: s, explicitCorrect, markdownBold };
}

interface LetterOptionMatch {
  rawLabel: string;
  body: string;
  explicitCorrect: boolean;
  markdownBold: boolean;
}

function parseLetterOption(line: string): LetterOptionMatch | null {
  let s = line.trim();
  if (!s) return null;

  let explicitCorrect = false;
  let wholeBold = false;

  // Check if entire line is bold: **A) text**
  const outer = stripOuterMarkdown(s);
  if (outer.wasBold) {
    wholeBold = true;
    s = outer.clean;
  }

  // Optional leading marker BEFORE the letter: *A), + A), ✅ A), [x] A)
  const preMarker = s.match(
    /^(?:(\[(?:x|X|\+|✓|✔)\])|([✅✓✔☑️☑])|(->|→)|(\*(?!\*))|(\+))\s*(.+)$/
  );
  if (preMarker) {
    // Be careful not to eat a plain bullet like "- A)" as correct; only explicit correct symbols
    explicitCorrect = true;
    s = preMarker[6].trim();
  } else {
    // Strip neutral bullet before option letter: "- A) ..." or "• A) ..."
    s = s.replace(/^[-–—•▪●○◦]\s+/, "").trim();
  }

  // Allow bold around just the letter prefix: **A)** text or **A.** text
  const boldPrefix = s.match(
    /^\*\*\s*(?:\(([A-Da-dА-ГСа-гс])([*+]?)\)|([A-Da-dА-ГСа-гс])([*+]?)([).:\]]))\s*\*\*\s*(.*)$/
  );
  if (boldPrefix) {
    const label = (boldPrefix[1] || boldPrefix[3]).toUpperCase();
    const inlineMark = boldPrefix[2] || boldPrefix[4];
    if (inlineMark) explicitCorrect = true;
    const bodyResult = stripCorrectMarkers(boldPrefix[6]);
    return {
      rawLabel: label,
      body: bodyResult.text,
      explicitCorrect: explicitCorrect || bodyResult.explicitCorrect,
      markdownBold: wholeBold || bodyResult.markdownBold,
    };
  }

  // Standard letter option formats:
  // (A) text | A) text | A. text | A: text | A] text | A - text | A*) text
  const parenLabel = s.match(/^\(([A-Da-dА-ГСа-гс])([*+]?)\)\s*(.*)$/);
  if (parenLabel) {
    const label = parenLabel[1].toUpperCase();
    if (parenLabel[2]) explicitCorrect = true;
    const bodyResult = stripCorrectMarkers(parenLabel[3]);
    return {
      rawLabel: label,
      body: bodyResult.text,
      explicitCorrect: explicitCorrect || bodyResult.explicitCorrect,
      markdownBold: wholeBold || bodyResult.markdownBold,
    };
  }

  const delimLabel = s.match(
    /^([A-Da-dА-ГСа-гс])([*+]?)(?:([).:\]])\s*|(\s*[-–—]\s+))(.*)$/
  );
  if (delimLabel) {
    const label = delimLabel[1].toUpperCase();
    const inlineMark = delimLabel[2];
    const delim = delimLabel[3] || delimLabel[4];
    const rest = delimLabel[5];

    // Guard against sentences starting with "А. С. Пушкин..." or "В. В. Маяковский" ONLY if no text after or looks like initials followed by a verb?
    // Actually if delim is "." and there is NO space after "." (e.g., "A.B."), ignore.
    if (delim === "." && !/^\s/.test(s.slice(label.length + inlineMark.length + 1))) {
      return null;
    }

    if (inlineMark) explicitCorrect = true;
    const bodyResult = stripCorrectMarkers(rest);
    return {
      rawLabel: label,
      body: bodyResult.text,
      explicitCorrect: explicitCorrect || bodyResult.explicitCorrect,
      markdownBold: wholeBold || bodyResult.markdownBold,
    };
  }

  return null;
}

function parseBulletOption(
  line: string
): { bulletChar: string; body: string; explicitCorrect: boolean; markdownBold: boolean } | null {
  const s = line.trim();
  const match = s.match(/^([-–—•▪●○◦*+✅✓✔])\s+(.+)$/);
  if (!match) return null;

  const bulletChar = match[1];
  const rest = match[2];
  const isCheckBullet = /^[✅✓✔]$/.test(bulletChar);
  const bodyResult = stripCorrectMarkers(rest);

  return {
    bulletChar,
    body: bodyResult.text,
    explicitCorrect: isCheckBullet || bodyResult.explicitCorrect,
    markdownBold: bodyResult.markdownBold,
  };
}

function parseNumberedOption(
  line: string
): { num: number; body: string; explicitCorrect: boolean; markdownBold: boolean } | null {
  const s = line.trim();
  const outer = stripOuterMarkdown(s);
  const working = outer.clean;

  const match = working.match(
    /^(?:([*+✅✓✔])\s*)?(?:\(([1-4])\)|([1-4])([*+]?)[).:\]])\s*(.+)$/
  );
  if (!match) return null;

  const preMark = match[1];
  const num = Number(match[2] || match[3]);
  const inlineMark = match[4];
  const bodyResult = stripCorrectMarkers(match[5]);

  return {
    num,
    body: bodyResult.text,
    explicitCorrect: Boolean(preMark || inlineMark) || bodyResult.explicitCorrect,
    markdownBold: outer.wasBold || bodyResult.markdownBold,
  };
}

function parseStandaloneAnswerLine(line: string): string | null {
  const { clean } = stripOuterMarkdown(line);
  const match = clean.match(
    /^(?:правильный\s+ответ|верный\s+ответ|правильный\s+вариант|ответ|ключ|correct\s+answer|answer)\s*[:\-–—=]\s*(.+)$/i
  );
  if (!match) return null;
  return match[1].trim();
}

/**
 * Splits lines that contain multiple options horizontally, e.g.:
 * "A) 3 А   B) 48 А   C) 8 А   D) 16 А"
 * "1. Вопрос? A) 3 А  B) 48 А  C) 8 А  D) 16 А"
 * "А) 3 А; Б) 48 А"
 */
function expandInlineOptions(lines: string[]): string[] {
  const result: string[] = [];

  // Matches an option marker at start or preceded by whitespace / ; / | / tab.
  // Leading symbols (*, +, ✅) attach to the NEXT option only when glued to the letter (e.g. "*B)")
  // or after an explicit separator ("; + B)"), so trailing markers ("Астана ✅   В)") stay on the previous option.
  const markerRe =
    /(?:(?:^(?:[*+✅✓✔]\s*)?)|(?:[;|/\t]\s*(?:[*+✅✓✔]\s*)?)|(?:\s+(?:[*+✅✓✔](?=[A-Da-dА-ГСа-гс(]))?))(?:\*\*)?(?:\(([A-Da-dА-ГСа-гс])\)|([A-Da-dА-ГСа-гс])[*+]?[).:\]])(?:\*\*)?(?=\s|$)/g;

  for (const line of lines) {
    if (!line.trim()) {
      result.push(line);
      continue;
    }

    const matches: Array<{ index: number; startOfMarker: number; label: string }> = [];
    markerRe.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = markerRe.exec(line)) !== null) {
      const label = (m[1] || m[2]).toUpperCase();
      // Determine exact start index of the option marker (excluding leading separator/whitespace)
      const fullMatch = m[0];
      const leadingSepLen = fullMatch.match(/^[\s;|/\t]+/)?.[0].length || 0;
      matches.push({
        index: m.index,
        startOfMarker: m.index + leadingSepLen,
        label,
      });
    }

    if (matches.length < 2) {
      result.push(line);
      continue;
    }

    // Verify the labels look like a real option sequence (distinct labels, strictly increasing order)
    const labels = matches.map((x) => x.label);
    const uniqueLabels = new Set(labels);
    const usesCyrillic = labels.some((l) => l === "Б" || l === "Г");
    const indices = labels.map((l) => {
      if (usesCyrillic) {
        if (l in CYRILLIC_TO_INDEX) return CYRILLIC_TO_INDEX[l];
        if (l in LATIN_TO_INDEX) return LATIN_TO_INDEX[l];
        return -1;
      }
      if (l in LATIN_TO_INDEX) return LATIN_TO_INDEX[l];
      if (l in LOOKALIKE_TO_INDEX) return LOOKALIKE_TO_INDEX[l];
      if (l in CYRILLIC_TO_INDEX) return CYRILLIC_TO_INDEX[l];
      return -1;
    });
    const strictlyIncreasing =
      indices.every((idx) => idx >= 0) &&
      indices.every((idx, k) => k === 0 || idx > indices[k - 1]);
    const isValidSequence = uniqueLabels.size === labels.length && strictlyIncreasing;

    if (!isValidSequence) {
      result.push(line);
      continue;
    }

    const prefix = line.slice(0, matches[0].startOfMarker).trim();
    if (prefix) {
      result.push(prefix);
    }

    for (let i = 0; i < matches.length; i++) {
      const start = matches[i].startOfMarker;
      const end = i + 1 < matches.length ? matches[i + 1].index : line.length;
      const chunk = line
        .slice(start, end)
        .replace(/[\s;|/]+$/, "")
        .trim();
      if (chunk) {
        result.push(chunk);
      }
    }
  }

  return result;
}

interface GlobalKeyResult {
  remainingLines: string[];
  answerMap: Map<number, string>;
  keyUsesCyrillic: boolean;
}

/**
 * Extracts a trailing answer key block, e.g.:
 * "Ответы: 1-А, 2-В, 3-Б, 4-Г"
 * or:
 * "Ключи:\n1. A\n2. C\n3. B"
 */
function extractGlobalAnswerKey(lines: string[]): GlobalKeyResult {
  const answerMap = new Map<number, string>();
  let keyStartIdx = -1;

  // 1. Look for explicit answer-key header in the second half (or after at least 3 lines)
  for (let i = Math.max(0, lines.length - 1); i >= 2; i--) {
    const { clean } = stripOuterMarkdown(lines[i]);
    if (
      /^(?:правильные\s+ответы|верные\s+ответы|ответы(?:\s+к\s+тесту)?|ключи(?:\s+к\s+тесту)?|ключ|answer\s+key|answers)\s*[:.\-–—]?\s*(.*)$/i.test(
        clean
      )
    ) {
      keyStartIdx = i;
      break;
    }
  }

  // 2. If no header, check if the final 1+ lines consist purely of key pairs like "1-А, 2-Б, 3-В"
  if (keyStartIdx === -1 && lines.length >= 4) {
    let idx = lines.length - 1;
    while (idx >= 0 && !lines[idx].trim()) idx--;
    if (idx >= 2) {
      const candidate = stripOuterMarkdown(lines[idx]).clean;
      const pairCount = (
        candidate.match(/\b\d{1,3}\s*[-–—.):=]?\s*[A-Da-dА-ГСа-гс1-4]\b/g) || []
      ).length;
      const stripped = candidate
        .replace(/\b\d{1,3}\s*[-–—.):=]?\s*[A-Da-dА-ГСа-гс1-4]\b/g, "")
        .replace(/[\s,;|.]+/g, "");
      if (pairCount >= 2 && stripped.length === 0) {
        keyStartIdx = idx;
      }
    }
  }

  if (keyStartIdx === -1) {
    return { remainingLines: lines, answerMap, keyUsesCyrillic: false };
  }

  const keyLines = lines.slice(keyStartIdx).map((l) => stripOuterMarkdown(l).clean.trim());
  const pairRe = /\b(\d{1,3})\s*[-–—.):=]?\s*([A-Da-dА-ГСа-гс1-4])(?=$|[\s,;.|)\]])/g;

  for (let idx = 0; idx < keyLines.length; idx++) {
    let line = keyLines[idx];
    if (!line) continue;
    if (idx === 0) {
      line = line.replace(
        /^(?:правильные\s+ответы|верные\s+ответы|ответы(?:\s+к\s+тесту)?|ключи(?:\s+к\s+тесту)?|ключ|answer\s+key|answers)\s*[:.\-–—]?\s*/i,
        ""
      );
      if (!line) continue;
    }

    // Check if the line has multiple pairs (e.g. "1-A, 2-B, 3-C" or "1. A  2. C")
    const allMatches = Array.from(line.matchAll(pairRe));
    if (allMatches.length >= 2) {
      for (const m of allMatches) {
        const qNum = Number(m[1]);
        const token = m[2].toUpperCase();
        if (qNum >= 1 && qNum <= 500) {
          answerMap.set(qNum, token);
        }
      }
      continue;
    }

    // Otherwise extract only the leading pair on this line (handles "1) А - 3 А" safely)
    const single = line.match(
      /^(\d{1,3})\s*[-–—.):=]?\s*([A-Da-dА-ГСа-гс1-4])(?=$|[\s,;.|)\-–—])/
    );
    if (single) {
      const qNum = Number(single[1]);
      const token = single[2].toUpperCase();
      if (qNum >= 1 && qNum <= 500) {
        answerMap.set(qNum, token);
      }
    }
  }

  if (answerMap.size === 0) {
    return { remainingLines: lines, answerMap, keyUsesCyrillic: false };
  }

  const tokens = Array.from(answerMap.values());
  const keyUsesCyrillic = tokens.some((t) => t === "Б" || t === "Г");

  return {
    remainingLines: lines.slice(0, keyStartIdx),
    answerMap,
    keyUsesCyrillic,
  };
}

function normalizeForMatch(s: string): string {
  return s
    .toLowerCase()
    .replace(/[.,;:!?«»"'`()[\]]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function resolveAnswerToken(
  tokenRaw: string,
  options: RawOption[],
  forceCyrillic?: boolean
): OptionLetter | null {
  const token = stripOuterMarkdown(tokenRaw).clean.trim();
  if (!token) return null;

  // Extract leading letter or number if token looks like "A) 3 А" or "Б - Париж" or just "B"
  const leadingLetterMatch = token.match(
    /^(?:\(([A-Da-dА-ГСа-гс1-4])\)|([A-Da-dА-ГСа-гс1-4])(?:\s*[).:\-–—]|\s*$))/
  );
  const labelChar = (leadingLetterMatch?.[1] || leadingLetterMatch?.[2])?.toUpperCase();

  if (labelChar) {
    // 1. Direct match against raw labels recorded on the question's options
    const directIdx = options.findIndex(
      (o) => o.rawLabel && o.rawLabel.toUpperCase() === labelChar
    );
    if (directIdx >= 0 && directIdx < 4) {
      return OPTION_KEYS[directIdx];
    }

    // 2. Numeric label 1..4
    if (/^[1-4]$/.test(labelChar)) {
      return OPTION_KEYS[Number(labelChar) - 1];
    }

    // 3. Determine whether options or key are Cyrillic vs Latin
    const optionLabels = options.map((o) => o.rawLabel?.toUpperCase() || "");
    const optionsAreCyrillic = optionLabels.some((l) => l === "Б" || l === "Г");
    const optionsAreLatin = optionLabels.some((l) => l === "B" || l === "D");

    if (forceCyrillic || optionsAreCyrillic) {
      if (labelChar in CYRILLIC_TO_INDEX) return OPTION_KEYS[CYRILLIC_TO_INDEX[labelChar]];
      if (labelChar in LATIN_TO_INDEX) return OPTION_KEYS[LATIN_TO_INDEX[labelChar]];
    } else if (optionsAreLatin) {
      if (labelChar in LATIN_TO_INDEX) return OPTION_KEYS[LATIN_TO_INDEX[labelChar]];
      // Cyrillic lookalike typed for Latin A/B/C vs Cyrillic А/Б/В/Г
      if (labelChar === "Б") return "B";
      if (labelChar === "Г") return "D";
      if (labelChar in LOOKALIKE_TO_INDEX) return OPTION_KEYS[LOOKALIKE_TO_INDEX[labelChar]];
    } else {
      if (labelChar in LATIN_TO_INDEX) return OPTION_KEYS[LATIN_TO_INDEX[labelChar]];
      if (labelChar in CYRILLIC_TO_INDEX) return OPTION_KEYS[CYRILLIC_TO_INDEX[labelChar]];
    }
  }

  // 4. Fallback: match answer text directly against option texts (e.g. "Ответ: Париж")
  const normToken = normalizeForMatch(
    token.replace(/^[A-Da-dА-ГСа-гс1-4][).:\-–—]\s*/, "")
  );
  if (normToken) {
    const exactIdx = options.findIndex((o) => normalizeForMatch(o.text) === normToken);
    if (exactIdx >= 0 && exactIdx < 4) {
      return OPTION_KEYS[exactIdx];
    }
    const partialIdx = options.findIndex((o) => {
      const optNorm = normalizeForMatch(o.text);
      return optNorm.length >= 2 && (optNorm.includes(normToken) || normToken.includes(optNorm));
    });
    if (partialIdx >= 0 && partialIdx < 4) {
      return OPTION_KEYS[partialIdx];
    }
  }

  return null;
}

/**
 * Tries to parse tab-separated rows pasted from Excel / Google Sheets / Word tables.
 * Supported columns:
 *   Question \t A \t B \t C \t D [\t Correct]
 *   № \t Question \t A \t B \t C \t D [\t Correct]
 */
function tryParseTsv(text: string): QuizParseResult | null {
  const rawLines = text
    .split("\n")
    .map((l) => l.trimEnd())
    .filter((l) => l.trim().length > 0);

  if (rawLines.length === 0) return null;

  const tabbedLines = rawLines.filter((l) => l.includes("\t"));
  if (tabbedLines.length === 0 || tabbedLines.length < rawLines.length * 0.7) {
    return null;
  }

  const rows = tabbedLines.map((l) => l.split("\t").map((c) => c.trim()));
  const hasFiveCols = rows.filter((r) => r.length >= 5).length;
  if (hasFiveCols === 0) return null;

  const questions: ParsedQuestion[] = [];
  const warnings: string[] = [];

  for (let i = 0; i < rows.length; i++) {
    let cols = rows[i];
    if (cols.length < 5) continue;

    // Skip header row
    if (
      i === 0 &&
      /^(?:№|#|вопрос|question|тест|текст)/i.test(cols[0]) &&
      cols.slice(1).some((c) => /^(?:a|а|вариант|option|ответ|answer|вопрос)/i.test(c))
    ) {
      continue;
    }

    // Optional leading index column
    if (/^\d{1,3}[.)]?$/.test(cols[0]) && cols.length >= 6) {
      cols = cols.slice(1);
    }

    const qText = cleanQuestionHeader(cols[0]).text;
    if (!qText) continue;

    const rawOpts: RawOption[] = cols.slice(1, 5).map((cell, idx) => {
      const cleaned = stripCorrectMarkers(
        cell.replace(/^[A-Da-dА-ГСа-гс][).:\]]\s*/, "")
      );
      return {
        text: cleaned.text,
        rawLabel: OPTION_KEYS[idx],
        explicitCorrect: cleaned.explicitCorrect,
        markdownBold: cleaned.markdownBold,
      };
    });

    let correctOption: OptionLetter = "A";
    let correctDetected = false;

    const explicitIdx = rawOpts.findIndex((o) => o.explicitCorrect);
    if (explicitIdx >= 0) {
      correctOption = OPTION_KEYS[explicitIdx];
      correctDetected = true;
    } else if (cols[5]) {
      const resolved = resolveAnswerToken(cols[5], rawOpts);
      if (resolved) {
        correctOption = resolved;
        correctDetected = true;
      }
    }

    const incompleteOptions = rawOpts.some((o) => !o.text);
    if (!correctDetected) {
      warnings.push(`Вопрос №${questions.length + 1}: правильный ответ не указан (выбран A)`);
    }

    questions.push({
      text: qText,
      optionA: rawOpts[0]?.text || "",
      optionB: rawOpts[1]?.text || "",
      optionC: rawOpts[2]?.text || "",
      optionD: rawOpts[3]?.text || "",
      correctOption,
      correctDetected,
      incompleteOptions,
    });
  }

  return questions.length > 0 ? { questions, warnings } : null;
}

/**
 * Fallback parser for plain blank-line-separated blocks without option prefixes:
 * Line 0: Question
 * Lines 1..4: Options A..D
 * Optional Line 5: Ответ: B
 */
function tryParsePlainBlocks(text: string): QuizParseResult | null {
  const blocks = text
    .trim()
    .split(/\n\s*\n+/)
    .map((b) =>
      b
        .split("\n")
        .map((l) => l.trim())
        .filter(Boolean)
    )
    .filter((lines) => lines.length >= 5);

  if (blocks.length === 0) return null;

  const questions: ParsedQuestion[] = [];
  const warnings: string[] = [];

  for (const lines of blocks) {
    const qText = cleanQuestionHeader(lines[0]).text;
    if (!qText) continue;

    const rawOpts: RawOption[] = [];
    for (let i = 1; i <= 4; i++) {
      const parsed = stripCorrectMarkers(lines[i] || "");
      rawOpts.push({
        text: parsed.text,
        explicitCorrect: parsed.explicitCorrect,
        markdownBold: parsed.markdownBold,
      });
    }

    let correctOption: OptionLetter = "A";
    let correctDetected = false;

    const explicitIdx = rawOpts.findIndex((o) => o.explicitCorrect);
    if (explicitIdx >= 0) {
      correctOption = OPTION_KEYS[explicitIdx];
      correctDetected = true;
    } else {
      const boldIdxs = rawOpts
        .map((o, idx) => (o.markdownBold ? idx : -1))
        .filter((idx) => idx >= 0);
      if (boldIdxs.length === 1) {
        correctOption = OPTION_KEYS[boldIdxs[0]];
        correctDetected = true;
      } else if (lines[5]) {
        const ans = parseStandaloneAnswerLine(lines[5]);
        if (ans) {
          const resolved = resolveAnswerToken(ans, rawOpts);
          if (resolved) {
            correctOption = resolved;
            correctDetected = true;
          }
        }
      }
    }

    if (!correctDetected) {
      warnings.push(`Вопрос №${questions.length + 1}: правильный ответ не найден (выбран A)`);
    }

    questions.push({
      text: qText,
      optionA: rawOpts[0].text,
      optionB: rawOpts[1].text,
      optionC: rawOpts[2].text,
      optionD: rawOpts[3].text,
      correctOption,
      correctDetected,
    });
  }

  return questions.length > 0 ? { questions, warnings } : null;
}

function finalizeRawQuestion(
  rawQ: RawQuestion,
  index: number,
  globalAnswerMap: Map<number, string>,
  keyUsesCyrillic: boolean
): ParsedQuestion | null {
  const qText = rawQ.textLines.join(" ").replace(/\s+/g, " ").trim();
  if (!qText || rawQ.options.length < 2) return null;

  const opts = rawQ.options.slice(0, 4);
  let correctOption: OptionLetter = "A";
  let correctDetected = false;

  // Priority 1: Explicit symbol marker (*, +, ✅, (верный))
  const explicitIdx = opts.findIndex((o) => o.explicitCorrect);
  if (explicitIdx >= 0) {
    correctOption = OPTION_KEYS[explicitIdx];
    correctDetected = true;
  }

  // Priority 2: Bullet character distinction (e.g., 3 options with "-" and 1 with "+" or "*")
  if (!correctDetected) {
    const specialBulletIdxs = opts
      .map((o, idx) => (o.bulletChar === "+" || o.bulletChar === "*" ? idx : -1))
      .filter((idx) => idx >= 0);
    const otherBullets = opts.filter(
      (o) => o.bulletChar && o.bulletChar !== "+" && o.bulletChar !== "*"
    );
    if (specialBulletIdxs.length === 1 && otherBullets.length >= 1) {
      correctOption = OPTION_KEYS[specialBulletIdxs[0]];
      correctDetected = true;
    }
  }

  // Priority 3: Inline standalone "Ответ: B" line
  if (!correctDetected && rawQ.explicitAnswerToken) {
    const resolved = resolveAnswerToken(rawQ.explicitAnswerToken, opts);
    if (resolved) {
      correctOption = resolved;
      correctDetected = true;
    }
  }

  // Priority 4: Unique Markdown bold option (e.g., ChatGPT bolded only the correct answer)
  if (!correctDetected) {
    const boldIdxs = opts
      .map((o, idx) => (o.markdownBold ? idx : -1))
      .filter((idx) => idx >= 0);
    if (boldIdxs.length === 1) {
      correctOption = OPTION_KEYS[boldIdxs[0]];
      correctDetected = true;
    }
  }

  // Priority 5: Global answer key at end of text
  if (!correctDetected && globalAnswerMap.size > 0) {
    const lookupNum = rawQ.number ?? index + 1;
    const keyToken = globalAnswerMap.get(lookupNum) ?? globalAnswerMap.get(index + 1);
    if (keyToken) {
      const resolved = resolveAnswerToken(keyToken, opts, keyUsesCyrillic);
      if (resolved) {
        correctOption = resolved;
        correctDetected = true;
      }
    }
  }

  const incompleteOptions = opts.length < 4 || opts.some((o) => !o.text.trim());

  return {
    text: qText,
    optionA: opts[0]?.text || "",
    optionB: opts[1]?.text || "",
    optionC: opts[2]?.text || "",
    optionD: opts[3]?.text || "",
    correctOption,
    correctDetected,
    incompleteOptions,
  };
}

function isNextLineExpectedOption(
  lines: string[],
  startIdx: number,
  currentOptionCount: number
): boolean {
  for (let j = startIdx; j < lines.length; j++) {
    const t = lines[j].trim();
    if (!t) continue;
    const letterOpt = parseLetterOption(t);
    if (letterOpt) {
      const expected = OPTION_KEYS[currentOptionCount];
      const expectedCyr = ["А", "Б", "В", "Г"][currentOptionCount];
      if (
        letterOpt.rawLabel === expected ||
        letterOpt.rawLabel === expectedCyr ||
        (currentOptionCount === 2 && letterOpt.rawLabel === "С")
      ) {
        return true;
      }
      return false;
    }
    const numOpt = parseNumberedOption(t);
    if (numOpt && numOpt.num === currentOptionCount + 1) {
      return true;
    }
    return false;
  }
  return false;
}

function lookaheadNumberedOptions(lines: string[], idx: number): boolean {
  const first = parseNumberedOption(lines[idx]);
  if (!first || first.num !== 1) return false;
  // Check if next non-empty line is option 2)
  for (let j = idx + 1; j < lines.length; j++) {
    const t = lines[j].trim();
    if (!t) continue;
    const second = parseNumberedOption(t);
    return Boolean(second && second.num === 2);
  }
  return false;
}

/**
 * Main plain-text quiz parser.
 */
export function parseQuizText(raw: string): QuizParseResult {
  const normalized = normalizeRawText(raw).trim();
  if (!normalized) {
    return { questions: [], warnings: [] };
  }

  // 1. Check for Excel / Google Sheets TSV format
  const tsvResult = tryParseTsv(normalized);
  if (tsvResult && tsvResult.questions.length > 0) {
    return tsvResult;
  }

  // 2. Split into lines and extract any global answer key block at the end
  const rawLines = normalized.split("\n");
  const { remainingLines, answerMap, keyUsesCyrillic } = extractGlobalAnswerKey(rawLines);

  // 3. Expand horizontal inline options (e.g., "A) ... B) ... C) ... D) ...")
  const lines = expandInlineOptions(remainingLines);

  // 4. Optional quiz title detection:
  // If first non-empty line is NOT numbered, doesn't end with '?', and the next non-empty line IS numbered "1. ..."
  let detectedTitle: string | undefined;
  let startIdx = 0;
  const firstNonEmptyIdx = lines.findIndex((l) => l.trim().length > 0);
  if (firstNonEmptyIdx >= 0) {
    const firstLine = stripOuterMarkdown(lines[firstNonEmptyIdx]).clean;
    const nextNonEmptyIdx = lines.findIndex(
      (l, idx) => idx > firstNonEmptyIdx && l.trim().length > 0
    );
    if (
      nextNonEmptyIdx >= 0 &&
      !detectQuestionStart(firstLine) &&
      !parseLetterOption(firstLine) &&
      !firstLine.endsWith("?")
    ) {
      const nextQ = detectQuestionStart(lines[nextNonEmptyIdx]);
      if (nextQ && nextQ.number === 1) {
        detectedTitle = firstLine
          .replace(/^(?:тема|название|тест)\s*[:\-–—]\s*/i, "")
          .trim();
        startIdx = nextNonEmptyIdx;
      }
    }
  }

  // 5. State machine parsing
  const rawQuestions: RawQuestion[] = [];
  let current: RawQuestion | null = null;
  let sawBlankLine = false;

  const pushCurrent = () => {
    if (current && current.textLines.length > 0 && current.options.length >= 2) {
      rawQuestions.push(current);
    }
    current = null;
  };

  for (let i = startIdx; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line) {
      sawBlankLine = true;
      continue;
    }

    // Standalone "Ответ: B" or "Объяснение: ..." line (only when current question already has options)
    if (current && current.options.length >= 2) {
      const ansToken = parseStandaloneAnswerLine(line);
      if (ansToken) {
        current.explicitAnswerToken = ansToken;
        sawBlankLine = false;
        continue;
      }
      if (isExplanationLine(line)) {
        sawBlankLine = false;
        continue;
      }
    }

    // Check if this is a letter option (A/B/C/D or А/Б/В/Г)
    const letterOpt = parseLetterOption(line);
    if (letterOpt && current && current.textLines.length > 0 && current.options.length < 4) {
      // First option must start with A/А so Russian initials like "В. И. Ленин" in question text aren't misparsed
      const isValidFirstLetter =
        current.options.length > 0 || letterOpt.rawLabel === "A" || letterOpt.rawLabel === "А";
      if (isValidFirstLetter) {
        current.options.push({
          text: letterOpt.body,
          rawLabel: letterOpt.rawLabel,
          explicitCorrect: letterOpt.explicitCorrect,
          markdownBold: letterOpt.markdownBold,
        });
        sawBlankLine = false;
        continue;
      }
    }

    // Check if this is a numbered option (1) 2) 3) 4)) inside a question
    if (current && current.textLines.length > 0 && current.options.length < 4) {
      const numOpt = parseNumberedOption(line);
      if (numOpt) {
        const isFirstNumOpt =
          current.options.length === 0 && lookaheadNumberedOptions(lines, i);
        const isContinuingNumOpt =
          current.options.length > 0 &&
          current.options.every((o) => o.rawLabel && /^[1-4]$/.test(o.rawLabel)) &&
          numOpt.num === current.options.length + 1;

        if (isFirstNumOpt || isContinuingNumOpt) {
          current.options.push({
            text: numOpt.body,
            rawLabel: String(numOpt.num),
            explicitCorrect: numOpt.explicitCorrect,
            markdownBold: numOpt.markdownBold,
          });
          sawBlankLine = false;
          continue;
        }
      }
    }

    // Check if this is an explicit numbered question start ("1. ...", "Вопрос 2: ...")
    const qStart = detectQuestionStart(line);
    if (qStart) {
      if (current && current.options.length >= 2) {
        pushCurrent();
      } else if (current && current.options.length === 0 && current.textLines.length > 0) {
        // Previous block had no options at all (maybe a subtitle); replace it
        current = null;
      }
      current = {
        number: qStart.number,
        textLines: qStart.text ? [qStart.text] : [],
        options: [],
      };
      sawBlankLine = false;
      continue;
    }

    // Check if this is a bullet option (-, •, *, +, ✅)
    if (current && current.textLines.length > 0 && current.options.length < 4) {
      const bulletOpt = parseBulletOption(line);
      if (bulletOpt) {
        current.options.push({
          text: bulletOpt.body,
          bulletChar: bulletOpt.bulletChar,
          explicitCorrect: bulletOpt.explicitCorrect,
          markdownBold: bulletOpt.markdownBold,
        });
        sawBlankLine = false;
        continue;
      }
    }

    // Plain text line handling
    if (!current) {
      const header = cleanQuestionHeader(line);
      current = {
        number: header.number,
        textLines: header.text ? [header.text] : [],
        options: [],
      };
      sawBlankLine = false;
      continue;
    }

    // If current question already has 4 options (or >= 2 options after a blank line / answer line),
    // this plain text line starts a NEW question!
    if (
      current.options.length >= 4 ||
      (current.options.length >= 2 && (sawBlankLine || current.explicitAnswerToken))
    ) {
      pushCurrent();
      const header = cleanQuestionHeader(line);
      current = {
        number: header.number,
        textLines: header.text ? [header.text] : [],
        options: [],
      };
      sawBlankLine = false;
      continue;
    }

    // If we are in the middle of collecting options (1..3 options) and next line is the next expected option,
    // treat this line as a wrapped continuation of the previous option!
    if (
      current.options.length > 0 &&
      current.options.length < 4 &&
      isNextLineExpectedOption(lines, i + 1, current.options.length)
    ) {
      const lastOpt = current.options[current.options.length - 1];
      const extra = stripCorrectMarkers(line);
      lastOpt.text = `${lastOpt.text} ${extra.text}`.trim();
      if (extra.explicitCorrect) lastOpt.explicitCorrect = true;
      sawBlankLine = false;
      continue;
    }

    // If current question has NO options yet, append to multi-line question text
    if (current.options.length === 0) {
      const { clean } = stripOuterMarkdown(line);
      current.textLines.push(clean);
      sawBlankLine = false;
      continue;
    }

    // Otherwise if we had 2-3 options and a new unnumbered text line arrives (not followed by next option),
    // start a new question
    if (current.options.length >= 2) {
      pushCurrent();
      const header = cleanQuestionHeader(line);
      current = {
        number: header.number,
        textLines: header.text ? [header.text] : [],
        options: [],
      };
      sawBlankLine = false;
    }
  }

  pushCurrent();

  // Finalize structured questions
  const questions: ParsedQuestion[] = [];
  const warnings: string[] = [];

  for (let i = 0; i < rawQuestions.length; i++) {
    const finalized = finalizeRawQuestion(rawQuestions[i], i, answerMap, keyUsesCyrillic);
    if (!finalized) continue;

    const qIndex = questions.length + 1;
    if (!finalized.correctDetected) {
      warnings.push(`Вопрос №${qIndex}: не удалось определить правильный ответ (проверьте вручную)`);
    }
    if (finalized.incompleteOptions) {
      warnings.push(`Вопрос №${qIndex}: заполнены не все 4 варианта ответа`);
    }
    questions.push(finalized);
  }

  if (questions.length > 0) {
    return { questions, warnings, detectedTitle };
  }

  // 6. Fallback: unlabeled blank-line-separated 5-line blocks
  const plainFallback = tryParsePlainBlocks(normalized);
  if (plainFallback && plainFallback.questions.length > 0) {
    return plainFallback;
  }

  return { questions: [], warnings: [] };
}

/* ==========================================================================
 * HTML Clipboard Style Extraction (Word / Google Docs / Notion / Web)
 * ========================================================================== */

interface StyledSegment {
  normText: string;
  isBold: boolean;
  isHighlighted: boolean;
  isUnderlined: boolean;
  color: string | null;
}

function isNonDefaultColor(rawColor: string | null): string | null {
  if (!rawColor) return null;
  const c = rawColor.trim().toLowerCase();
  if (
    !c ||
    c === "inherit" ||
    c === "initial" ||
    c === "windowtext" ||
    c === "black" ||
    c === "#000" ||
    c === "#000000" ||
    c === "rgb(0, 0, 0)" ||
    c === "rgb(0,0,0)" ||
    c === "rgba(0, 0, 0, 1)" ||
    c === "#111" ||
    c === "#111111" ||
    c === "#222" ||
    c === "#222222" ||
    c === "#333" ||
    c === "#333333"
  ) {
    return null;
  }
  return c;
}

function isHighlightBackground(rawBg: string | null): boolean {
  if (!rawBg) return false;
  const bg = rawBg.trim().toLowerCase();
  if (
    !bg ||
    bg === "none" ||
    bg === "transparent" ||
    bg === "inherit" ||
    bg === "initial" ||
    bg === "white" ||
    bg === "#fff" ||
    bg === "#ffffff" ||
    bg === "rgb(255, 255, 255)" ||
    bg === "rgba(0, 0, 0, 0)"
  ) {
    return false;
  }
  return true;
}

function isBoldWeight(weight: string | null): boolean {
  if (!weight) return false;
  const w = weight.trim().toLowerCase();
  if (w === "bold" || w === "bolder") return true;
  const num = Number(w);
  return !Number.isNaN(num) && num >= 600;
}

function extractStyledSegmentsFromHtml(html: string): StyledSegment[] {
  if (typeof DOMParser === "undefined" || !html.trim()) return [];

  const doc = new DOMParser().parseFromString(html, "text/html");
  const segments: StyledSegment[] = [];

  const inspectElementStyles = (
    el: Element
  ): { isBold: boolean; isHighlighted: boolean; isUnderlined: boolean; color: string | null } => {
    const tag = el.tagName.toLowerCase();
    const styleAttr = el.getAttribute("style") || "";
    const style = (el as HTMLElement).style;

    let isBold = tag === "b" || tag === "strong" || isBoldWeight(style?.fontWeight || null);
    let isHighlighted =
      tag === "mark" ||
      isHighlightBackground(style?.backgroundColor || null) ||
      isHighlightBackground(style?.background || null) ||
      /mso-highlight\s*:\s*[^;]+/i.test(styleAttr);
    const isUnderlined =
      tag === "u" ||
      (style?.textDecoration || "").toLowerCase().includes("underline") ||
      (style?.textDecorationLine || "").toLowerCase().includes("underline");
    let color = isNonDefaultColor(style?.color || el.getAttribute("color") || null);

    // Also inspect inline style regex for mso-highlight or styles jsdom/browsers might normalize
    const bgMatch = styleAttr.match(/background(?:-color)?\s*:\s*([^;]+)/i);
    if (bgMatch && isHighlightBackground(bgMatch[1])) {
      isHighlighted = true;
    }
    const fwMatch = styleAttr.match(/font-weight\s*:\s*([^;]+)/i);
    if (fwMatch && isBoldWeight(fwMatch[1])) {
      isBold = true;
    }
    const colorMatch = styleAttr.match(/(?:^|;)\s*color\s*:\s*([^;]+)/i);
    if (!color && colorMatch) {
      color = isNonDefaultColor(colorMatch[1]);
    }

    return { isBold, isHighlighted, isUnderlined, color };
  };

  // Analyze each block-level node (p, li, div without nested blocks, td)
  const blocks = doc.body.querySelectorAll("p, li, div, td, tr");

  blocks.forEach((block) => {
    // Skip wrapper divs/trs that contain nested p/li/div blocks
    if (
      (block.tagName === "DIV" || block.tagName === "TR") &&
      block.querySelector("p, li, div, td")
    ) {
      return;
    }

    const fullText = (block.textContent || "").replace(/\s+/g, " ").trim();
    if (!fullText) return;

    // Strip leading option letter prefix when measuring whether the answer BODY is styled
    const strippedBody = fullText.replace(/^(?:\([A-Da-dА-ГСа-гс1-4]\)|[A-Da-dА-ГСа-гс1-4][).:\]])\s*/, "").trim();
    const normFull = normalizeForMatch(fullText);
    const normBody = normalizeForMatch(strippedBody);

    // Accumulate character counts with each style across text nodes inside this block
    let totalChars = 0;
    let boldChars = 0;
    let highlightChars = 0;
    let underlineChars = 0;
    const colorCounts = new Map<string, number>();

    const walk = (
      node: Node,
      inherited: {
        isBold: boolean;
        isHighlighted: boolean;
        isUnderlined: boolean;
        color: string | null;
      }
    ) => {
      if (node.nodeType === Node.TEXT_NODE) {
        const raw = (node.textContent || "").replace(/\s+/g, " ");
        const clean = raw.trim();
        if (!clean) return;
        // Skip pure prefix like "A)" or "Б." so bold option prefixes don't trick detection
        if (/^(?:\([A-Da-dА-ГСа-гс1-4]\)|[A-Da-dА-ГСа-гс1-4][).:\]])$/.test(clean)) {
          return;
        }
        const len = clean.length;
        totalChars += len;
        if (inherited.isBold) boldChars += len;
        if (inherited.isHighlighted) highlightChars += len;
        if (inherited.isUnderlined) underlineChars += len;
        if (inherited.color) {
          colorCounts.set(inherited.color, (colorCounts.get(inherited.color) || 0) + len);
        }
        return;
      }

      if (node.nodeType === Node.ELEMENT_NODE) {
        const own = inspectElementStyles(node as Element);
        const next = {
          isBold: inherited.isBold || own.isBold,
          isHighlighted: inherited.isHighlighted || own.isHighlighted,
          isUnderlined: inherited.isUnderlined || own.isUnderlined,
          color: own.color || inherited.color,
        };
        node.childNodes.forEach((child) => walk(child, next));
      }
    };

    walk(block, inspectElementStyles(block));

    if (totalChars === 0) return;

    let dominantColor: string | null = null;
    for (const [col, count] of colorCounts.entries()) {
      if (count >= totalChars * 0.6) {
        dominantColor = col;
        break;
      }
    }

    const segBase = {
      isBold: boldChars >= totalChars * 0.65,
      isHighlighted: highlightChars >= totalChars * 0.5,
      isUnderlined: underlineChars >= totalChars * 0.65,
      color: dominantColor,
    };

    if (normBody) {
      segments.push({ normText: normBody, ...segBase });
    }
    if (normFull && normFull !== normBody) {
      segments.push({ normText: normFull, ...segBase });
    }
  });

  return segments;
}

/**
 * Parses pasted quiz text and, if HTML clipboard data is provided (Word / Google Docs),
 * also detects correct answers marked with bold, highlight, underline, or distinct text color.
 */
export function parseQuizFromClipboard(plainText: string, html?: string): QuizParseResult {
  const result = parseQuizText(plainText);
  if (!html || result.questions.length === 0) {
    return result;
  }

  const segments = extractStyledSegmentsFromHtml(html);
  if (segments.length === 0) {
    return result;
  }

  let usedHtmlStyles = false;
  let searchCursor = 0;

  const updatedQuestions = result.questions.map((q) => {
    const optionTexts = [q.optionA, q.optionB, q.optionC, q.optionD].map(normalizeForMatch);

    // Match option segments sequentially from searchCursor so duplicate options ("Да"/"Нет") across questions stay aligned
    let localCursor = searchCursor;
    const matchedSegs = optionTexts.map((optNorm) => {
      if (!optNorm) return null;
      for (let i = localCursor; i < segments.length; i++) {
        if (segments[i].normText === optNorm) {
          localCursor = i + 1;
          return segments[i];
        }
      }
      // Fallback to anywhere from searchCursor if DOM order differed slightly
      for (let i = searchCursor; i < segments.length; i++) {
        if (segments[i].normText === optNorm) {
          return segments[i];
        }
      }
      return null;
    });

    searchCursor = localCursor;

    if (q.correctDetected) return q;

    // Check style signals in order of reliability:
    // 1. Highlight / background color (most intentional in Word)
    const highlightIdxs = matchedSegs
      .map((s, idx) => (s?.isHighlighted ? idx : -1))
      .filter((idx) => idx >= 0);
    if (highlightIdxs.length === 1) {
      usedHtmlStyles = true;
      return { ...q, correctOption: OPTION_KEYS[highlightIdxs[0]], correctDetected: true };
    }

    // 2. Bold text on exactly 1 of the 4 options
    const boldIdxs = matchedSegs
      .map((s, idx) => (s?.isBold ? idx : -1))
      .filter((idx) => idx >= 0);
    if (boldIdxs.length === 1) {
      usedHtmlStyles = true;
      return { ...q, correctOption: OPTION_KEYS[boldIdxs[0]], correctDetected: true };
    }

    // 3. Underline on exactly 1 of the 4 options
    const underlineIdxs = matchedSegs
      .map((s, idx) => (s?.isUnderlined ? idx : -1))
      .filter((idx) => idx >= 0);
    if (underlineIdxs.length === 1) {
      usedHtmlStyles = true;
      return { ...q, correctOption: OPTION_KEYS[underlineIdxs[0]], correctDetected: true };
    }

    // 4. Distinct text color on exactly 1 of the 4 options
    const colorIdxs = matchedSegs
      .map((s, idx) => (s?.color ? idx : -1))
      .filter((idx) => idx >= 0);
    if (colorIdxs.length === 1) {
      usedHtmlStyles = true;
      return { ...q, correctOption: OPTION_KEYS[colorIdxs[0]], correctDetected: true };
    }

    return q;
  });

  // Recompute warnings after HTML style detection
  const warnings: string[] = [];
  updatedQuestions.forEach((q, idx) => {
    if (!q.correctDetected) {
      warnings.push(`Вопрос №${idx + 1}: не удалось определить правильный ответ (проверьте вручную)`);
    }
    if (q.incompleteOptions) {
      warnings.push(`Вопрос №${idx + 1}: заполнены не все 4 варианта ответа`);
    }
  });

  return {
    ...result,
    questions: updatedQuestions,
    warnings,
    usedHtmlStyles,
  };
}
