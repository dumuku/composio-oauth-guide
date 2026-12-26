import type Anthropic from "@anthropic-ai/sdk";

// Writes a made-up answer in the format in which Claude streams real ones.

export type MockMessage = {
  content: Record<string, unknown>[];
  stop_reason?: Anthropic.StopReason;
  usage?: Partial<Record<keyof Anthropic.Usage, unknown>>;
};

export function toEventStream({ content, stop_reason, usage }: MockMessage): string {
  const counts = {
    input_tokens: 1000,
    output_tokens: 500,
    cache_read_input_tokens: 0,
    cache_creation_input_tokens: 0,
    server_tool_use: { web_search_requests: 1, web_fetch_requests: 1 },
    ...usage,
  };
  const events: Record<string, unknown>[] = [
    {
      type: "message_start",
      message: {
        id: "msg_mock",
        type: "message",
        role: "assistant",
        model: "claude-opus-5-6",
        content: [],
        stop_reason: null,
        stop_sequence: null,
        usage: { ...counts, output_tokens: 0 },
      },
    },
    ...content.flatMap((block, index) => [
      {
        type: "content_block_start",
        index,
        content_block: "text" in block ? { ...block, text: "" } : block,
      },
      ...("text" in block
        ? [
            {
              type: "content_block_delta",
              index,
              delta: { type: "text_delta", text: block.text },
            },
          ]
        : []),
      { type: "content_block_stop", index },
    ]),
    {
      type: "message_delta",
      delta: { stop_reason: stop_reason ?? "end_turn", stop_sequence: null },
      usage: counts,
    },
    { type: "message_stop" },
  ];
  return events
    .map((event) => `event: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`)
    .join("");
}
