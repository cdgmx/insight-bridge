import { PromptDefinition } from './prompt-interfaces.js';
import {
  ListPromptsResult,
  GetPromptResult,
} from '@modelcontextprotocol/sdk/types.js';
import { getAllPrompts, getPromptByName } from './prompt-definitions.js';
import { renderPrompt } from './prompt-renderer.js';

export class PromptManager {
  private prompts: PromptDefinition[];

  constructor() {
    this.prompts = getAllPrompts();
  }

  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  listPrompts(_cursor?: string): ListPromptsResult {
    const promptList = this.prompts.map(prompt => ({
      name: prompt.name,
      title: prompt.title,
      description: prompt.description,
      arguments: prompt.arguments?.map(arg => ({
        name: arg.name,
        description: arg.description,
        required: arg.required ?? false,
      })),
    }));

    return {
      prompts: promptList,
      nextCursor: undefined,
    };
  }

  getPrompt(name: string, args: Record<string, string> = {}): GetPromptResult {
    const prompt = getPromptByName(name);
    if (!prompt) {
      throw new Error(`Prompt not found: ${name}`);
    }

    const result = renderPrompt(prompt, args);

    return {
      description: result.description,
      messages: result.messages.map(msg => ({
        role: msg.role,
        content: {
          type: 'text' as const,
          text: msg.content.text,
        },
      })),
    };
  }

  hasPrompt(name: string): boolean {
    return getPromptByName(name) !== undefined;
  }

  getPromptNames(): string[] {
    return this.prompts.map(p => p.name);
  }
}
