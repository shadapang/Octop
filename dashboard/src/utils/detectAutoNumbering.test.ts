/**
 * Octop「多行输入自动续序号」— 纯函数层契约测试（表驱动）
 *
 * 目标仓库：Octop / dashboard（React 18 + TS + Vite + Vitest, environment=jsdom, globals=true）
 * 运行：cd dashboard && npx vitest run src/utils/detectAutoNumbering.test.ts
 * 落地位置：把本文件放到 dashboard/src/utils/ 下（vitest include 覆盖 src 下所有 *.test.ts）
 *
 * ⚠️ 开发未完成即可跑：本文件只锁「输入 → 输出」契约，不锁实现。
 * 开发侧签名若与下方 ASSUMED 契约不同，只改 §ADAPTER 一个函数，用例表一行都不用动。
 *
 * ── ASSUMED CONTRACT（与方案 §1.5 的 detectAutoNumbering(line) 对齐，扩展 ctx）──
 *   detectAutoNumbering(line: string, ctx?: {
 *     enabled?: boolean;              // 功能开关，默认 true；false 时恒返回 null（T11/E7）
 *     caretAtLineEnd?: boolean;       // 光标是否在行尾，默认 true；false 时恒不补号（T6/E6）
 *     expectedNumber?: number|null;   // 期望的「下一序号」；传入时要求 line 的序号 === expectedNumber-1（连续才补，P1/T7）
 *     separators?: string[];          // 启用的分隔符集合，默认 ["、", "."]（P3）
 *   }) => null | {
 *     nextPrefix: string;             // 要插入新行的前缀，如 "2、"（含缩进原样回填）
 *     number: number;                 // 续上的序号，如 2
 *     separator: string;              // 跟随当行的分隔符，"、" 或 "."
 *     indent: string;                 // 当行前导缩进，原样
 *   }
 *
 * 判定约定：null = 不触发补号（Enter 行为完全等同原生）。
 */

import { describe, expect, it } from "vitest";

// ─────────────────────────────────────────────────────────────
// §ADAPTER — 唯一对接点。开发落地后只改这里（import 路径 + 返回值归一）。
// ─────────────────────────────────────────────────────────────
import { detectAutoNumbering } from "./detectAutoNumbering";

type Result = { nextPrefix: string; number: number; separator: string; indent: string } | null;
type Ctx = {
  enabled?: boolean;
  caretAtLineEnd?: boolean;
  expectedNumber?: number | null;
  separators?: string[];
};

/** 归一化：允许开发直接返回 string（"2、"）或 null，也允许返回完整对象。 */
function detect(line: string, ctx: Ctx = {}): Result {
  const raw = (detectAutoNumbering as (l: string, c?: Ctx) => unknown)(line, ctx);
  if (raw === null || raw === undefined) return null;
  if (typeof raw === "string") {
    const m = raw.match(/^(\s*)(\d+)([、.])$/);
    if (!m) throw new Error(`ADAPTER: 无法归一化返回值 ${JSON.stringify(raw)}`);
    return { nextPrefix: raw, number: Number(m[2]), separator: m[3], indent: m[1] };
  }
  const o = raw as Result;
  if (!o || typeof o.nextPrefix !== "string") {
    throw new Error(`ADAPTER: 返回值不符合契约: ${JSON.stringify(raw)}`);
  }
  return o;
}

// ─────────────────────────────────────────────────────────────
// 用例表：expect === null 表示「不触发」
// 列：id(对齐方案) | 说明 | line | ctx | expect
// ─────────────────────────────────────────────────────────────
type Case = {
  id: string;
  desc: string;
  line: string;
  ctx?: Ctx;
  expect: { nextPrefix: string; number: number; separator: string; indent: string } | null;
};

const r = (nextPrefix: string, number: number, separator: string, indent = "") => ({
  nextPrefix,
  number,
  separator,
  indent,
});

const NORMAL: Case[] = [
  { id: "T1", desc: "中文顿号首行 → 续 2、", line: "1、苹果", expect: r("2、", 2, "、") },
  { id: "T2", desc: "英文点首行 → 续 2.", line: "1.香蕉", expect: r("2.", 2, ".") },
  { id: "T3", desc: "链式第 2 步（连续）", line: "2、香蕉", ctx: { expectedNumber: 3 }, expect: r("3、", 3, "、") },
  { id: "T4", desc: "多位数字不丢位", line: "10、x", expect: r("11、", 11, "、") },
];

const BOUNDARY: Case[] = [
  { id: "T5a", desc: "空行不触发", line: "", expect: null },
  { id: "T5b", desc: "纯空白行不触发", line: "   　 ", expect: null },
  { id: "T6", desc: "光标不在行尾 → 不补号", line: "1、苹果", ctx: { caretAtLineEnd: false }, expect: null },
  {
    id: "T7",
    desc: "序号不连续（删行后跳号）→ 连续策略下不补",
    line: "2、b",
    ctx: { expectedNumber: 4 },
    expect: null,
  },
  { id: "T8", desc: "粘贴块末行续号（末行 3、→ 4、）", line: "3、c", expect: r("4、", 4, "、") },
  { id: "T9a", desc: "序号 0 不识别", line: "0、x", expect: null },
  { id: "T9b", desc: "数字后无分隔符", line: "1x", expect: null },
  { id: "T9c", desc: "数字与分隔符之间有空格", line: "1 、x", expect: null },
  { id: "T9d", desc: "非数字开头自由文本", line: "今天天气不错", expect: null },
  { id: "T9e", desc: "未启用的分隔符（全角点/括号）", line: "1）x", expect: null },
  { id: "T9f", desc: "非整数序号", line: "1.5、x", expect: null },
  { id: "T10a", desc: "1 个全角空格缩进仍识别（容差内）", line: "　1、x", expect: r("　2、", 2, "、", "　") },
  { id: "T10b", desc: "4 个半角空格缩进仍识别（容差上界）", line: "    1. x", expect: r("    2.", 2, ".", "    ") },
  { id: "T10c", desc: "5 个半角空格超容差 → 不触发", line: "     1、x", expect: null },
  { id: "T11", desc: "功能开关关闭 → 恒不触发", line: "1、苹果", ctx: { enabled: false }, expect: null },
  {
    id: "T12",
    desc: "分隔符集合可配：仅启用 . 时「1、」不触发",
    line: "1、苹果",
    ctx: { separators: ["."] },
    expect: null,
  },
];

const REGRESSION: Case[] = [
  { id: "R1", desc: "普通文本行行为不变", line: "这是一段普通说明文字", expect: null },
  {
    id: "R2",
    desc: "Markdown 有序列表行「1. 」— 纯函数层仍识别，互斥策略由 hook 层决定（见 OPEN-2）",
    line: "1. 列表项",
    expect: r("2.", 2, "."),
  },
  { id: "R4a", desc: "IME 组合输入后的 CJK 内容不影响判定", line: "1、你好世界", expect: r("2、", 2, "、") },
  { id: "R4b", desc: "全角数字不识别（只收半角阿拉伯数字）", line: "１、苹果", expect: null },
  { id: "R3a", desc: "序号后无内容（仅前缀）仍续号", line: "1、", expect: r("2、", 2, "、") },
  { id: "R3b", desc: "序号后跟空格与内容", line: "1. 内容", expect: r("2.", 2, ".") },
  { id: "R3c", desc: "三位数进位 999 → 1000（见 OPEN-3）", line: "999、x", expect: r("1000、", 1000, "、") },
];

const ALL: Case[] = [...NORMAL, ...BOUNDARY, ...REGRESSION];

function runCases(title: string, cases: Case[]) {
  describe(title, () => {
    for (const c of cases) {
      it(`${c.id} — ${c.desc}`, () => {
        const got = detect(c.line, c.ctx ?? {});
        if (c.expect === null) {
          expect(got, `${c.id} 期望不触发，实际 ${JSON.stringify(got)}`).toBeNull();
          return;
        }
        expect(got, `${c.id} 期望触发补号`).not.toBeNull();
        expect(got!.nextPrefix).toBe(c.expect.nextPrefix);
        expect(got!.number).toBe(c.expect.number);
        expect(got!.separator).toBe(c.expect.separator);
        expect(got!.indent).toBe(c.expect.indent);
      });
    }
  });
}

runCases("正常路径（Happy Path）", NORMAL);
runCases("边界（Boundary）", BOUNDARY);
runCases("回归（Regression）", REGRESSION);

// ─────────────────────────────────────────────────────────────
// 结构不变式：不依赖具体文案，任何一条触发结果都必须自洽
// ─────────────────────────────────────────────────────────────
describe("契约不变式", () => {
  it("触发结果的前缀必为 indent + (number+1) + separator", () => {
    for (const c of ALL) {
      const got = detect(c.line, c.ctx ?? {});
      if (!got) continue;
      expect(got.nextPrefix).toBe(`${got.indent}${got.number}${got.separator}`);
      expect(["、", "."]).toContain(got.separator);
      expect(Number.isInteger(got.number) && got.number >= 2).toBe(true);
    }
  });

  it("enabled=false 时对任意输入恒返回 null", () => {
    for (const line of ["1、a", "1. a", "12.", "　3、", "0、", "abc", ""]) {
      expect(detect(line, { enabled: false }), `enabled=false: ${line}`).toBeNull();
    }
  });

  it("caretAtLineEnd=false 时对任意输入恒返回 null", () => {
    for (const line of ["1、a", "9.", "10、"]) {
      expect(detect(line, { caretAtLineEnd: false }), `mid-caret: ${line}`).toBeNull();
    }
  });

  it("纯函数无副作用：同输入两次调用结果一致，且不改动入参字符串", () => {
    const line = "1、苹果";
    const a = detect(line);
    const b = detect(line);
    expect(a).toEqual(b);
    expect(line).toBe("1、苹果");
  });
});

// ─────────────────────────────────────────────────────────────
// 待开发确认的开放项（不阻塞：确认前用 it.skip，确认后改为 it）
// ─────────────────────────────────────────────────────────────
describe("OPEN ITEMS（需方案/开发拍板后启用）", () => {
  // 2026-12-07 开发侧已拍板，按方案 §2.1 说明由 it.skip 改为 it（结论见
  // generated/octop_auto_numbering_dev.md §4）
  it("OPEN-1: 版本号样式「1.2.3」不误判为编号行 → null", () => {
    expect(detect("1.2.3 版本说明")).toBeNull();
  });
  it("OPEN-2: Markdown 编辑器内「1. 」由原生列表接管 → null（互斥策略）", () => {
    expect(detect("1. 列表项", { markdownListOwner: "native" } as Ctx)).toBeNull();
  });
  it("OPEN-3: 4 位数仍识别（与 R3c 一致，不设位数上限）", () => {
    expect(detect("1000、x")?.nextPrefix).toBe("1001、");
  });
});
