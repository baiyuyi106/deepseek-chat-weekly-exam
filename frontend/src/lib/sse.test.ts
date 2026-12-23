import { SseParser } from "./sse";

describe("SseParser", () => {
  it("parses split chunks and Chinese content", () => {
    const parser = new SseParser();
    expect(parser.feed("event: meta\r\ndata: {\"model\":\"fl")).toEqual([]);
    const events = parser.feed(
      "ash\"}\r\n\r\nevent: delta\ndata: {\"content\":\"你好\"}\n\n",
    );

    expect(events).toEqual([
      { event: "meta", data: { model: "flash" } },
      { event: "delta", data: { content: "你好" } },
    ]);
  });

  it("handles multiple events in one chunk and flushes the remainder", () => {
    const parser = new SseParser();
    const first = parser.feed(
      "event: delta\ndata: {\"content\":\"A\"}\n\nevent: done\ndata: {\"finish_reason\":\"stop\"}",
    );
    expect(first).toEqual([{ event: "delta", data: { content: "A" } }]);
    expect(parser.flush()).toEqual([
      { event: "done", data: { finish_reason: "stop" } },
    ]);
  });

  it("joins a CRLF boundary split across network chunks", () => {
    const parser = new SseParser();
    expect(parser.feed('event: delta\r\ndata: {"content":"A"}\r')).toEqual([]);
    expect(parser.feed("\n\r\nevent: done\n")).toEqual([
      { event: "delta", data: { content: "A" } },
    ]);
  });
});

