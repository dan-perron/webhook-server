import config from 'config';
import {
  GoogleGenerativeAI,
  HarmBlockThreshold,
  HarmCategory,
} from '@google/generative-ai';
import type { AIClient } from './AIClient.js';
import {
  basePrompt,
  cabinPrompt,
  getOotpChatPrompt,
  getSportsPrompt,
  politicsPrompt,
  specialistPrompt,
} from '../../consts/prompts.js';
import { aiLogger } from '../../utils/logging/index.js';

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

  async chat({ input, systemPrompt }) {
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
    try {
      return await this.send(model, messages, lastMessage.parts);
    } catch (error) {
      if (!fallbackModel || fallbackModel === model) throw error;
      aiLogger.warn('Google AI model failed, trying the fallback', {
        model,
        fallbackModel,
        error: error.message,
      });
      return this.send(fallbackModel, messages, lastMessage.parts);
    }
  }

  private async send(model: string, history, text: string): Promise<string> {
    const timeoutMs: number = config.get('googleai.timeoutMs');
    const chat = this.genAI.getGenerativeModel({ model }).startChat({
      // The SDK appends to the array it is given.
      history: [...history],
      generationConfig: {},
      safetySettings: this.getSafetySettings(),
    });

    // An overloaded model can hang instead of returning an error.
    let timer: NodeJS.Timeout;
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(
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
      return (
        parts
          .filter((part) => !(part as { thought?: boolean }).thought)
          .map((part) => part.text ?? '')
          .join('') || firstPart
      );
    } finally {
      clearTimeout(timer);
    }
  }

  cabinChat({ input }) {
    const systemPrompt = basePrompt + cabinPrompt;
    return this.chat({ input, systemPrompt });
  }

  ootpChat({ turnInfo, input, powerRankings, reminders }) {
    const systemPrompt =
      basePrompt + getOotpChatPrompt({ turnInfo, powerRankings, reminders });
    return this.chat({ input, systemPrompt });
  }

  politicsChat({ input }) {
    const systemPrompt = basePrompt + politicsPrompt;
    return this.chat({ input, systemPrompt });
  }

  specialistChat({ input }) {
    const systemPrompt = basePrompt + specialistPrompt;
    return this.chat({ input, systemPrompt });
  }

  sportsChat({ input, data }) {
    const systemPrompt = basePrompt + getSportsPrompt({ data });
    return this.chat({ input, systemPrompt });
  }

  generatePowerRankings() {
    return Promise.resolve('');
  }

  testChat({ input }) {
    return this.chat({ input, systemPrompt: basePrompt });
  }

  genericChat({ input, reminders }) {
    let systemPrompt = basePrompt;
    if (reminders) {
      systemPrompt += `

Here are a list of reminders:
${reminders}`;
    } else {
      systemPrompt += `

There are no reminders.`;
    }
    return this.chat({ input, systemPrompt });
  }
}
