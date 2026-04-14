import OpenAI from 'openai';

type ChatMessage = {
  role: 'system' | 'user' | 'assistant';
  content: string;
};

const DEFAULT_GROQ_BASE_URL = 'https://api.groq.com/openai/v1';
const DEFAULT_GROQ_MODEL = 'openai/gpt-oss-120b';

let groqClient: OpenAI | null = null;

function getGroqClient() {
  const apiKey = process.env.AI_API_KEY;

  if (!apiKey) {
    throw new Error('AI_API_KEY não configurada no backend.');
  }

  if (!groqClient) {
    groqClient = new OpenAI({
      apiKey,
      baseURL: process.env.AI_BASE_URL || DEFAULT_GROQ_BASE_URL,
    });
  }

  return groqClient;
}

export async function streamAIReply(
  messages: ChatMessage[],
  onChunk: (text: string) => void,
) {
  const stream = await getGroqClient().chat.completions.create({
    model: process.env.AI_MODEL || DEFAULT_GROQ_MODEL,
    messages,
    stream: true,
    temperature: 0.7,
  });

  for await (const part of stream) {
    const delta = part.choices?.[0]?.delta?.content;
    if (delta) onChunk(delta);
  }
}
