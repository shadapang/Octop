import { act, fireEvent, render, screen } from "@testing-library/react";
import { useRef, useState } from "react";
import type { MutableRefObject, RefObject } from "react";
import { describe, expect, it, vi } from "vitest";
import { useSlashMentionInput } from "./useSlashMentionInput";
import type { AutoNumberingContext } from "../../../utils/detectAutoNumbering";

/**
 * Hook 层 DOM 用例：验证自动续序号接在「产生换行的键」上，
 * 且不抢发送键、开关可关、行中间不触发、连续才补。
 */

type HarnessProps = {
  initial: string;
  enterToSend?: boolean;
  autoNumbering?: AutoNumberingContext;
  submitRef: MutableRefObject<() => void>;
};

function Harness({
  initial,
  enterToSend = true,
  autoNumbering,
  submitRef,
}: HarnessProps) {
  const [text, setText] = useState(initial);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const { handleKeyDown } = useSlashMentionInput({
    text,
    setText,
    textareaRef: textareaRef as RefObject<HTMLTextAreaElement>,
    slashCommands: [],
    labelFor: () => "",
    locale: "en",
    availableExperts: [],
    selectedConnectors: [],
    onSend: vi.fn(),
    onNewChat: vi.fn(),
    onCancel: vi.fn(),
    isStreaming: false,
    onSubmitRef: submitRef,
    enterToSend,
    autoNumbering,
  });

  return (
    <textarea
      ref={textareaRef}
      aria-label="composer"
      value={text}
      onChange={(e) => setText(e.target.value)}
      onKeyDown={handleKeyDown}
    />
  );
}

/** 把光标放到指定偏移（默认行尾/文末），模拟真实输入位置。 */
function placeCaret(el: HTMLTextAreaElement, offset?: number) {
  const at = offset ?? el.value.length;
  el.setSelectionRange(at, at);
}

function setup(props: Omit<HarnessProps, "submitRef">) {
  const submit = vi.fn();
  const submitRef: MutableRefObject<() => void> = { current: submit };
  render(<Harness {...props} submitRef={submitRef} />);
  const el = screen.getByLabelText("composer") as HTMLTextAreaElement;
  return { el, submit };
}

describe("useSlashMentionInput — 自动续序号（hook 层）", () => {
  it("A1 桌面端 Shift+Enter 在编号行换行时补号", () => {
    const { el } = setup({ initial: "1、苹果" });
    placeCaret(el);
    fireEvent.keyDown(el, { key: "Enter", shiftKey: true });
    expect(el.value).toBe("1、苹果\n2、");
  });

  it("A2 Enter 仍是发送键，不被续号抢走", () => {
    const { el, submit } = setup({ initial: "1、苹果" });
    placeCaret(el);
    fireEvent.keyDown(el, { key: "Enter", shiftKey: false });
    expect(submit).toHaveBeenCalledTimes(1);
    expect(el.value).toBe("1、苹果"); // 未插入任何序号
  });

  it("A3 开关关闭后 Shift+Enter 不补号", () => {
    const { el } = setup({ initial: "1、苹果", autoNumbering: { enabled: false } });
    placeCaret(el);
    fireEvent.keyDown(el, { key: "Enter", shiftKey: true });
    expect(el.value).toBe("1、苹果");
  });

  it("A4 光标在行中间时 Shift+Enter 不补号", () => {
    const { el } = setup({ initial: "1、苹果" });
    placeCaret(el, 2); // 落在 "1、" 与 "苹果" 之间
    fireEvent.keyDown(el, { key: "Enter", shiftKey: true });
    expect(el.value).toBe("1、苹果");
  });

  it("A5 链式续号：连续编号才补（第 2 行 Enter 出 3、）", () => {
    const { el } = setup({ initial: "1、a\n2、b" });
    placeCaret(el);
    fireEvent.keyDown(el, { key: "Enter", shiftKey: true });
    expect(el.value).toBe("1、a\n2、b\n3、");
  });

  it("A6 跳号（上一行 1、当前行 3、）不补号", () => {
    const { el } = setup({ initial: "1、a\n3、b" });
    placeCaret(el);
    fireEvent.keyDown(el, { key: "Enter", shiftKey: true });
    expect(el.value).toBe("1、a\n3、b");
  });

  it("A7 分隔符跟随当行：点号行续 2.", () => {
    const { el } = setup({ initial: "1. apple" });
    placeCaret(el);
    fireEvent.keyDown(el, { key: "Enter", shiftKey: true });
    expect(el.value).toBe("1. apple\n2.");
  });

  it("A8 移动端（enterToSend=false）Enter 即换行键，触发补号", () => {
    const { el, submit } = setup({ initial: "1、苹果", enterToSend: false });
    placeCaret(el);
    fireEvent.keyDown(el, { key: "Enter", shiftKey: false });
    expect(el.value).toBe("1、苹果\n2、");
    expect(submit).not.toHaveBeenCalled();
  });

  it("A9 非编号行 Shift+Enter 行为不变（不拦截）", () => {
    const { el } = setup({ initial: "今天天气不错" });
    placeCaret(el);
    const prevented = fireEvent.keyDown(el, { key: "Enter", shiftKey: true }) === false;
    expect(prevented).toBe(false); // 未调用 preventDefault
    expect(el.value).toBe("今天天气不错");
  });

  it("A10 删除中间行后不自动重排（其余行序号保持原样）", () => {
    const { el } = setup({ initial: "1、a\n2、b\n3、c" });
    // 删掉第 2 行
    act(() => {
      el.setSelectionRange(4, 8);
      fireEvent.change(el, { target: { value: "1、a\n3、c" } });
    });
    placeCaret(el); // 光标在 "3、c" 行尾
    fireEvent.keyDown(el, { key: "Enter", shiftKey: true });
    // 跳号不补（连续策略），且 1、3、未被改写
    expect(el.value).toBe("1、a\n3、c");
  });

  it("A11 粘贴带编号整段后，Enter 基于末行续号", () => {
    const { el } = setup({ initial: "" });
    act(() => {
      fireEvent.change(el, { target: { value: "1、a\n2、b\n3、c" } });
    });
    placeCaret(el);
    fireEvent.keyDown(el, { key: "Enter", shiftKey: true });
    expect(el.value).toBe("1、a\n2、b\n3、c\n4、");
  });

  it("A12 缩进跟随当行", () => {
    const { el } = setup({ initial: "　1、x" });
    placeCaret(el);
    fireEvent.keyDown(el, { key: "Enter", shiftKey: true });
    expect(el.value).toBe("　1、x\n　2、");
  });

  it("A13a markdownListOwner=native 时点号让位", () => {
    const { el } = setup({ initial: "1. item", autoNumbering: { markdownListOwner: "native" } });
    placeCaret(el);
    fireEvent.keyDown(el, { key: "Enter", shiftKey: true });
    expect(el.value).toBe("1. item");
  });

  it("A13b markdownListOwner=native 时顿号仍续号", () => {
    const { el } = setup({ initial: "1、item", autoNumbering: { markdownListOwner: "native" } });
    placeCaret(el);
    fireEvent.keyDown(el, { key: "Enter", shiftKey: true });
    expect(el.value).toBe("1、item\n2、");
  });

  it("A14 IME 组合态 Enter 不触发续号（R4）", () => {
    const { el } = setup({ initial: "1、苹果" });
    placeCaret(el);
    fireEvent.keyDown(el, { key: "Enter", shiftKey: true, isComposing: true });
    fireEvent.keyDown(el, { key: "Enter", shiftKey: true, keyCode: 229 });
    expect(el.value).toBe("1、苹果");
  });
});
