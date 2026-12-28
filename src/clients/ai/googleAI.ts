import { setTimeout } from 'node:timers/promises';
import config from 'config';
import {
  GoogleGenerativeAI,
  HarmBlockThreshold,
  HarmCategory,
} from '@google/generative-ai';
import type { AIClient, ChatRequest } from './AIClient.js';
import { aiLogger } from '../../utils/logging/index.js';

const RETRY_DELAY_MS = 3000;

export class GoogleAI implements AIClient {
  genAI = new GoogleGenerativeAI(config.get('googleai.key'));

  getSafetySettings() {
    return [
      {
        category: HarmCategory.HARM_CATEGORY_DANGEROUS_CONTENT,
        threshold: HarmBlockThreshold.BLOCK_NONE,
      },
      {
        category: HarmCategory.HARM_CATEGORY_HATE_SPEECH,
        threshold: HarmBlockThreshold.BLOCK_NONE,
      },
      {
        category: HarmCategory.HARM_CATEGORY_SEXUALLY_EXPLICIT,
        threshold: HarmBlockThreshold.BLOCK_NONE,
      },
      {
        category: HarmCategory.HARM_CATEGORY_HARASSMENT,
        threshold: HarmBlockThreshold.BLOCK_NONE,
      },
    ];
  }

  async chat({
    input,
    systemPrompt,
    timeoutMs = config.get('googleai.timeoutMs'),
  }: ChatRequest): Promise<string> {
    const messages = [
      { role: 'user', parts: systemPrompt },
      { role: 'model', parts: 'okay' },
    ];
    messages.push(
      ...input.map((i) => {
        return {
          parts: i.content,
          role: i.role === 'assistant' ? 'model' : 'user',
          name: i.name,
        };
      })
    );
    messages.splice(
      -1,
      0,
      { role: 'user', parts: `I am ${input.at(-1).name}` },
      { role: 'model', parts: 'okay' }
    );
    aiLogger.debug('Google AI chat request', { messages });
    const lastMessage = messages.pop();
    const model: string = config.get('googleai.model');
    const fallbackModel: string = config.get('googleai.fallbackModel');
    // The fallback gets a second chance, because "high demand" errors are common
    // and usually pass quickly.
    const attempts = [model, fallbackModel, fallbackModel].filter(Boolean);
    for (const [index, attempt] of attempts.entries()) {
      try {
        return await this.send(attempt, messages, lastMessage.parts, timeoutMs);
      } catch (error) {
        const next = attempts[index + 1];
        const retryable = next !== attempt || error.message.includes('[503 ');
        if (!next || !retryable) throw error;
        aiLogger.warn('Google AI model failed, trying again', {
          model: attempt,
          next,
          error: error.message,
        });
        if (next === attempt) await setTimeout(RETRY_DELAY_MS);
      }
    }
  }

  private async send(
    model: string,
    history,
    text: string,
    timeoutMs: number
  ): Promise<string> {
    const chat = this.genAI.getGenerativeModel({ model }).startChat({
      // The SDK appends to the array it is given.
      history: [...history],
      generationConfig: {},
      safetySettings: this.getSafetySettings(),
    });

    // An overloaded model can hang instead of returning an error.
    let timer: NodeJS.Timeout;
    const timeout = new Promise<never>((_, reject) => {
      timer = globalThis.setTimeout(
        () => reject(new Error(`${model} timed out after ${timeoutMs}ms`)),
        timeoutMs
      );
    });
    try {
      const result = await Promise.race([chat.sendMessage(text), timeout]);
      const response = await result.response;
      aiLogger.debug('Google AI chat response', { model, response });
      // text() throws if the reply was blocked, but otherwise only returns the
      // first part, and newer models split their replies.
      const firstPart = response.text();
      const parts = response.candidates?.[0]?.content?.parts ?? [];
      const reply =
        parts
          .filter((part) => !(part as { thought?: boolean }).thought)
          .map((part) => part.text ?? '')
          .join('') || firstPart;
      if (!reply.trim()) throw new Error(`${model} returned an empty reply`);
      return reply;
    } finally {
      clearTimeout(timer);
    }
  }
}
