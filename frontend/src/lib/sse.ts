export interface ParsedServerEvent {
  event: string;
  data: Record<string, unknown>;
}

export class SseParser {
  private buffer = "";

  feed(chunk: string): ParsedServerEvent[] {
    this.buffer = `${this.buffer}${chunk}`.replace(/\r\n/g, "\n");
    return this.drain();
  }

  flush(): ParsedServerEvent[] {
    const remaining = this.buffer.trim();
    this.buffer = "";
    if (!remaining) {
      return [];
    }
    return this.parseBlock(remaining);
  }

  private drain(): ParsedServerEvent[] {
    const events: ParsedServerEvent[] = [];
    let boundary = this.buffer.indexOf("\n\n");
    while (boundary >= 0) {
      const block = this.buffer.slice(0, boundary);
      this.buffer = this.buffer.slice(boundary + 2);
      events.push(...this.parseBlock(block));
      boundary = this.buffer.indexOf("\n\n");
    }
    return events;
  }

  private parseBlock(block: string): ParsedServerEvent[] {
    if (!block.trim()) {
      return [];
    }
    let event = "message";
    const dataLines: string[] = [];
    for (const line of block.split("\n")) {
      if (line.startsWith("event:")) {
        event = line.slice(6).trim();
      } else if (line.startsWith("data:")) {
        dataLines.push(line.slice(5).trimStart());
      }
    }
    if (dataLines.length === 0) {
      return [];
    }
    const parsed = JSON.parse(dataLines.join("\n")) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      throw new Error("SSE 数据格式无效");
    }
    return [{ event, data: parsed as Record<string, unknown> }];
  }
}

