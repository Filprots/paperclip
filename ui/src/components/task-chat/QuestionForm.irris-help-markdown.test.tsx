// @vitest-environment jsdom
// irris: a question's help text is Markdown in the shared question form too — the form every open card uses since
// 2026.1207.0, the inbox's included — so a decision page's link can be opened (IRRISketch todo 2026-12-11_5/02).
import { act } from "react";
import { createRoot } from "react-dom/client";
import { MemoryRouter } from "react-router-dom";
import { expect, it, vi } from "vitest";
import { ThemeProvider } from "@/context/ThemeContext";
import { QuestionForm } from "./QuestionForm";
vi.mock("./TaskChatRichInput", () => ({ TaskChatRichInput: () => <textarea /> }));
it("renders a question's help text as Markdown, so a decision page's link can be opened (irris)", async () => {
  const host = document.createElement("div"); document.body.append(host); const root = createRoot(host);
  try {
    await act(async () => root.render(<MemoryRouter><ThemeProvider><QuestionForm id="q" questionSet={{ schema: "paperclip.question_set.v1", questions: [
      { id: "d", prompt: "Do you take the recommendations?", helpText: "[Open the decision page](/api/attachments/att-1/content) — the options in full.",
        answerMode: "single_select", required: true, options: [{ id: "a", label: "A" }, { id: "b", label: "B" }] },
    ] }} onSubmit={vi.fn()} /></ThemeProvider></MemoryRouter>));
    const link = host.querySelector<HTMLAnchorElement>('a[href="/api/attachments/att-1/content"]');
    expect(link?.textContent).toBe("Open the decision page");
    expect(host.textContent).toContain("the options in full.");
    expect(host.textContent).not.toContain("[Open the decision page]");
  } finally { await act(async () => root.unmount()); host.remove(); localStorage.clear(); }
});
