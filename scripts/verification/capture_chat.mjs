import fs from "node:fs/promises";

const baseUrl = process.env.VERIFY_BASE_URL || "http://127.0.0.1:8080";
const cdpUrl = process.env.VERIFY_CDP_URL || "http://127.0.0.1:9333";
const screenshotPath =
  process.env.VERIFY_SCREENSHOT || "chat-page-verification.png";

const sleep = (milliseconds) =>
  new Promise((resolve) => setTimeout(resolve, milliseconds));

async function jsonRequest(path, init = {}) {
  const response = await fetch(`${baseUrl}/api${path}`, init);
  const payload = await response.json();
  if (!response.ok) {
    throw new Error(
      `API request failed (${response.status}): ${JSON.stringify(payload)}`,
    );
  }
  return payload;
}

const email = `visual-${Date.now()}@example.com`;
const registered = await jsonRequest("/auth/register", {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({
    display_name: "视觉验收用户",
    email,
    password: "Visual-test-password-2026",
  }),
});
const token = registered.access_token;
const authHeaders = {
  Authorization: `Bearer ${token}`,
  "Content-Type": "application/json",
};

await jsonRequest("/account/api-key", {
  method: "PUT",
  headers: authHeaders,
  body: JSON.stringify({ api_key: "sk-visual-smoke-test-0000" }),
});
const conversation = await jsonRequest("/conversations", {
  method: "POST",
  headers: authHeaders,
  body: JSON.stringify({ model_key: "flash" }),
});

const streamResponse = await fetch(
  `${baseUrl}/api/conversations/${conversation.id}/messages`,
  {
    method: "POST",
    headers: {
      ...authHeaders,
      Accept: "text/event-stream",
    },
    body: JSON.stringify({
      content: "FastAPI SSE StreamingResponse 怎么使用",
      model: "flash",
      deep_thinking: true,
      web_search: true,
      regenerate: false,
    }),
  },
);
if (!streamResponse.ok) {
  throw new Error(`SSE smoke request failed (${streamResponse.status})`);
}
const streamText = await streamResponse.text();
if (!streamText.includes("event: sources")) {
  throw new Error("Context7 sources event missing from production SSE stream");
}

const targets = await fetch(`${cdpUrl}/json/list`).then((response) =>
  response.json(),
);
const target = targets.find((item) => item.type === "page");
if (!target) {
  throw new Error("No Edge page target found");
}

const socket = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((resolve, reject) => {
  socket.addEventListener("open", resolve, { once: true });
  socket.addEventListener("error", reject, { once: true });
});

let requestId = 0;
const pending = new Map();
const eventWaiters = new Map();

socket.addEventListener("message", (event) => {
  const message = JSON.parse(event.data);
  if (message.id && pending.has(message.id)) {
    const { resolve, reject } = pending.get(message.id);
    pending.delete(message.id);
    if (message.error) {
      reject(new Error(message.error.message));
    } else {
      resolve(message.result);
    }
    return;
  }
  if (message.method && eventWaiters.has(message.method)) {
    const resolvers = eventWaiters.get(message.method);
    eventWaiters.delete(message.method);
    for (const resolve of resolvers) {
      resolve(message.params);
    }
  }
});

function send(method, params = {}) {
  requestId += 1;
  const currentId = requestId;
  return new Promise((resolve, reject) => {
    pending.set(currentId, { resolve, reject });
    socket.send(JSON.stringify({ id: currentId, method, params }));
  });
}

function waitForEvent(method, timeoutMs = 10000) {
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => {
      reject(new Error(`Timed out waiting for ${method}`));
    }, timeoutMs);
    const wrapped = (params) => {
      clearTimeout(timeout);
      resolve(params);
    };
    const existing = eventWaiters.get(method) || [];
    existing.push(wrapped);
    eventWaiters.set(method, existing);
  });
}

async function evaluate(expression) {
  const result = await send("Runtime.evaluate", {
    expression,
    awaitPromise: true,
    returnByValue: true,
  });
  if (result.exceptionDetails) {
    throw new Error(result.exceptionDetails.text);
  }
  return result.result.value;
}

await send("Page.enable");
await send("Runtime.enable");
const loadEvent = waitForEvent("Page.loadEventFired");
await send("Page.navigate", { url: `${baseUrl}/login` });
await loadEvent;

await evaluate(
  `localStorage.setItem("deepseek_chat_access_token", ${JSON.stringify(token)}); location.href = "/chat"; true`,
);
await sleep(1600);

for (let attempt = 0; attempt < 20; attempt += 1) {
  const count = await evaluate(
    `document.querySelectorAll(".conversation-item").length`,
  );
  if (count > 0) {
    break;
  }
  await sleep(250);
}
await evaluate(`document.querySelector(".conversation-item")?.click(); true`);
await sleep(1200);
await evaluate(
  `document.querySelector(".chat-scroll")?.scrollTo({ top: document.querySelector(".chat-scroll").scrollHeight }); true`,
);
await sleep(300);

const diagnostics = await evaluate(`JSON.stringify({
  title: document.title,
  heading: document.querySelector(".welcome-panel h1")?.textContent || null,
  conversationItems: document.querySelectorAll(".conversation-item").length,
  messages: document.querySelectorAll(".message-row").length,
  sourceCards: document.querySelectorAll(".source-item").length,
  text: document.body.innerText.slice(0, 500)
})`);

const screenshot = await send("Page.captureScreenshot", {
  format: "png",
  captureBeyondViewport: false,
});
await fs.writeFile(screenshotPath, Buffer.from(screenshot.data, "base64"));
console.log(diagnostics);
console.log(`Screenshot written to ${screenshotPath}`);
await send("Browser.close").catch(() => undefined);
socket.close();

