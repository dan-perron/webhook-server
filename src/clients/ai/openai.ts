import config from 'config';
import { Configuration, OpenAIApi } from 'openai';
import type { AIClient, ChatRequest } from './AIClient.js';
import { aiLogger } from '../../utils/logging/index.js';

export class OpenAI implements AIClient {
  private openai = new OpenAIApi(
    new Configuration({ apiKey: config.get('openai.key') })
  );

  async chat({ input, systemPrompt, timeoutMs }: ChatRequest) {
    const messages = [
      { role: 'system' as const, content: systemPrompt },
      ...input,
    ];
    aiLogger.debug('OpenAI chat request', { messages });
    const completion = await this.openai.createChatCompletion(
      { model: config.get('openai.model'), messages },
      { timeout: timeoutMs }
    );
    const { choices } = completion.data;
    aiLogger.debug('OpenAI chat response', { choices });
    return choices[0].message.content;
  }
}
