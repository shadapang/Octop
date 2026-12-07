/**
 * 多行输入「自动续序号」纯函数层。
 *
 * 契约（与 generated/tests/detectAutoNumbering.test.ts 的 ASSUMED CONTRACT 一致）：
 *   detectAutoNumbering(line, ctx?) -> null | { nextPrefix, number, separator, indent }
 *
 * null = 不触发补号，Enter/Shift+Enter 行为完全等同原生。
 * 本模块不依赖 React / DOM，纯字符串进、纯对象出，便于单测与编辑器解耦。
 */

export type AutoNumberingResult = {
  /** 要插入到新行开头的文本，形如 "2、" / "    3."（含原缩进回填） */
  nextPrefix: string;
  /** 续上的序号 */
  number: number;
  /** 跟随当行的分隔符 */
  separator: string;
  /** 当行前导缩进，原样回填 */
  indent: string;
};

export type AutoNumberingContext = {
  /** 功能开关，默认 true；false 时恒返回 null（E7 / T11） */
  enabled?: boolean;
  /** 光标是否在行尾，默认 true；行中间换行不补号（E6 / T6） */
  caretAtLineEnd?: boolean;
  /**
   * 期望写入新行的序号。传入时要求当行序号 === expectedNumber - 1，
   * 即「只在连续编号时补号」（P1 / T7）。不传或 null = 不做连续性校验。
   */
  expectedNumber?: number | null;
  /** 启用的分隔符集合，默认 ["、", "."]（P3 / T12） */
  separators?: string[];
  /**
   * Markdown 有序列表归属。"native" 时英文点号 "N." 让位给编辑器原生列表，
   * 本函数对点号行返回 null（OPEN-2 结论，仅影响 "."，不影响 "、"）。
   */
  markdownListOwner?: "native" | "auto";
};

const DEFAULT_SEPARATORS = ["、", "."];
/** 缩进容差：半角空格 ≤4、全角空格 ≤2（方案 §1.2） */
const MAX_HALF_WIDTH_INDENT = 4;
const MAX_FULL_WIDTH_INDENT = 2;

function isIndentWithinTolerance(indent: string): boolean {
  let half = 0;
  let full = 0;
  for (const ch of indent) {
    if (ch === " ") half += 1;
    else if (ch === "　") full += 1;
    else return false; // 制表符等其它空白一律不认，避免把代码块缩进当列表
  }
  return half <= MAX_HALF_WIDTH_INDENT && full <= MAX_FULL_WIDTH_INDENT;
}

function escapeForRegex(ch: string): string {
  return ch.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * 判定 `line` 是否为「自动编号行」，并给出下一行应补的前缀。
 */
export function detectAutoNumbering(
  line: string,
  ctx: AutoNumberingContext = {},
): AutoNumberingResult | null {
  const {
    enabled = true,
    caretAtLineEnd = true,
    expectedNumber = null,
    separators = DEFAULT_SEPARATORS,
    markdownListOwner = "auto",
  } = ctx;

  if (!enabled) return null;
  if (!caretAtLineEnd) return null;
  if (!separators || separators.length === 0) return null;
  if (typeof line !== "string") return null;
  if (line.trim() === "") return null; // 空行 / 纯空白行（T5）

  const indentMatch = /^([ \u3000]*)([\s\S]*)$/.exec(line);
  if (!indentMatch) return null;
  const indent = indentMatch[1];
  const rest = indentMatch[2];
  if (rest === "") return null;
  if (!isIndentWithinTolerance(indent)) return null; // 缩进超容差（T10c）

  // 半角数字 + 分隔符，二者之间不得有空格（T9c）；数字必须紧跟分隔符（T9b）
  const markerMatch = /^(\d+)(.)/.exec(rest);
  if (!markerMatch) return null;
  const digits = markerMatch[1];
  const separator = markerMatch[2];

  const number = Number(digits);
  if (!Number.isInteger(number) || number < 1) return null; // 0、/ 前导非法（T9a）
  if (!separators.includes(separator)) return null; // 未启用的分隔符（T9e）

  const afterSeparator = rest.slice(digits.length + 1);

  // "1.5、x" / "1.2.3" 这类小数与版本号不是列表标记（T9f / OPEN-1）
  if (separator === "." && /^\d/.test(afterSeparator)) return null;

  // Markdown 原生有序列表接管点号时，让位给编辑器（OPEN-2）
  if (markdownListOwner === "native" && separator === ".") return null;

  // 连续性校验（P1 / T7）
  if (expectedNumber !== null && expectedNumber !== undefined) {
    if (number !== expectedNumber - 1) return null;
  }

  const nextNumber = number + 1;
  const nextPrefix = `${indent}${nextNumber}${separator}`;
  return { nextPrefix, number: nextNumber, separator, indent };
}

/**
 * 取光标所在的整行文本。
 */
export function lineAtCaret(text: string, caret: number): { line: string; lineEnd: number; lineStart: number } {
  const safeCaret = Math.max(0, Math.min(caret, text.length));
  const lineStart = text.lastIndexOf("\n", safeCaret - 1) + 1;
  let lineEnd = text.indexOf("\n", safeCaret);
  if (lineEnd === -1) lineEnd = text.length;
  return { line: text.slice(lineStart, lineEnd), lineStart, lineEnd };
}

/**
 * 从全文推导「新行应出现的序号」，用于连续才补的策略。
 * 取光标之前最近一条编号行的序号 + 1；其前没有任何编号行时返回 null（不校验连续性）。
 */
export function resolveExpectedNumber(
  text: string,
  caret: number,
  separators: string[] = DEFAULT_SEPARATORS,
): number | null {
  const before = text.slice(0, caret);
  const lines = before.split("\n");
  // 最后一行是当前行，由 detectAutoNumbering 自己判定，这里只看它之前的行
  for (let i = lines.length - 2; i >= 0; i -= 1) {
    const hit = detectAutoNumbering(lines[i], { separators, expectedNumber: null });
    // hit.number 已是「该上一行序号 + 1」，即上一行之后本应出现的序号；
    // 而 expectedNumber 语义是「新行要写的序号」= 当前行序号 + 1，
    // 当前行序号又应等于上一行序号 + 1，故这里再 +1。
    if (hit) return hit.number + 1;
  }
  return null;
}

export { DEFAULT_SEPARATORS, escapeForRegex };
