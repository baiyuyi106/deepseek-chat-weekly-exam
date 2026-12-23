import { render, screen } from "@testing-library/react";

import type { Message } from "../types";
import { ChatMessage } from "./ChatMessage";

const failedMessage: Message = {
  id: "assistant-1",
  role: "assistant",
  content: "",
  reasoning_content: null,
  model_key: "flash",
  deep_thinking: false,
  web_search: false,
  sources: [],
  status: "failed",
  created_at: new Date().toISOString(),
};

describe("ChatMessage", () => {
  it("shows an explicit failure state instead of a permanent loading animation", () => {
    render(
      <ChatMessage
        message={failedMessage}
        streaming={false}
        canRegenerate={false}
        onRegenerate={() => undefined}
      />,
    );

    expect(screen.getByText("本次生成失败，请检查 API Key 或稍后重试。")).toBeInTheDocument();
    expect(screen.getByRole("alert")).toHaveTextContent("模型服务没有返回可用内容");
    expect(screen.queryByText("本次回答未生成内容。")).not.toBeInTheDocument();
  });
});

