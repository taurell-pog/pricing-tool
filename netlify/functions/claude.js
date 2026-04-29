// Edge Function: proxy to Anthropic API with streaming pass-through.
// Streams from Anthropic to keep the connection alive past Netlify's 40s
// response-header timeout, then collapses the SSE stream into a single JSON
// response shape for the browser. Returns the LAST text block (post-tool-use).

export default async function (req) {
  if (req.method === "OPTIONS") {
    return new Response(null, {
      status: 204,
      headers: {
        "Access-Control-Allow-Origin": "*",
        "Access-Control-Allow-Headers": "Content-Type",
        "Access-Control-Allow-Methods": "POST, OPTIONS",
      },
    });
  }
  if (req.method !== "POST") return new Response("Method Not Allowed", { status: 405 });

  const apiKey = Netlify.env.get("ANTHROPIC_API_KEY");
  if (!apiKey) {
    return jsonResp({ error: { message: "ANTHROPIC_API_KEY not configured" } }, 500);
  }

  try {
    const body = await req.json();
    const upstreamBody = { ...body, stream: true };

    const upstream = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-api-key": apiKey,
        "anthropic-version": "2023-06-01",
        "anthropic-beta": "web-search-2025-03-05,prompt-caching-2024-07-31",
      },
      body: JSON.stringify(upstreamBody),
    });

    if (!upstream.ok) {
      const errText = await upstream.text();
      return new Response(errText, {
        status: upstream.status,
        headers: { "Content-Type": "application/json", "Access-Control-Allow-Origin": "*" },
      });
    }

    // Stream-and-collapse: read SSE events from Anthropic, concatenate text blocks,
    // return the LAST text block (the final answer after all tool uses).
    const reader = upstream.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";
    let currentBlock = "";
    let lastBlock = "";
    let stopReason = null;
    let usage = null;

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split("\n");
      buffer = lines.pop() || "";
      for (const raw of lines) {
        const line = raw.trim();
        if (!line.startsWith("data:")) continue;
        const data = line.slice(5).trim();
        if (!data || data === "[DONE]") continue;
        try {
          const ev = JSON.parse(data);
          if (ev.type === "content_block_start" && ev.content_block?.type === "text") {
            currentBlock = "";
          } else if (ev.type === "content_block_delta" && ev.delta?.type === "text_delta") {
            currentBlock += ev.delta.text;
          } else if (ev.type === "content_block_stop") {
            if (currentBlock) lastBlock = currentBlock;
            currentBlock = "";
          } else if (ev.type === "message_delta" && ev.delta) {
            if (ev.delta.stop_reason) stopReason = ev.delta.stop_reason;
            if (ev.usage) usage = ev.usage;
          }
        } catch (e) {/* ignore */}
      }
    }
    if (currentBlock && !lastBlock) lastBlock = currentBlock;

    return jsonResp({
      content: [{ type: "text", text: lastBlock }],
      stop_reason: stopReason,
      usage,
    }, 200);
  } catch (err) {
    return jsonResp({ error: { message: err.message } }, 500);
  }
}

function jsonResp(obj, status) {
  return new Response(JSON.stringify(obj), {
    status,
    headers: { "Content-Type": "application/json", "Access-Control-Allow-Origin": "*" },
  });
}

export const config = { path: "/.netlify/functions/claude" };
