export interface ChatMessage {
  role: 'user' | 'assistant';
  // Slack user ID.
  name: string;
  content: string;
}

export interface ChatRequest {
  systemPrompt: string;
  // The Slack thread, oldest message first.
  input: ChatMessage[];
  // Overrides the client's default, for replies that take longer to write.
  timeoutMs?: number;
}

export interface AIClient {
  chat(request: ChatRequest): Promise<string>;
}
