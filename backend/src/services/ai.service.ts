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

function sanitizeGeneratedTitle(rawTitle: string) {
  const cleaned = rawTitle
    .replace(/^["'`]+|["'`]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim();

  return cleaned.slice(0, 200);
}

export async function generateChatTitle(messages: ChatMessage[]) {
  const completion = await getGroqClient().chat.completions.create({
    model: process.env.AI_MODEL || DEFAULT_GROQ_MODEL,
    temperature: 0.2,
    messages: [
      {
        role: 'system',
        content:
          'You write chat titles. Detect main language used in conversation and write title in that same language. Return only one short title, 3 to 6 words, no quotes, no markdown, no punctuation unless required.',
      },
      {
        role: 'user',
        content: `Create best concise title for this conversation:\n\n${messages
          .map((message) => `${message.role}: ${message.content}`)
          .join('\n')}`,
      },
    ],
  });

  const rawTitle = completion.choices[0]?.message?.content?.trim();

  if (!rawTitle) {
    throw new Error('Modelo não retornou título.');
  }

  return sanitizeGeneratedTitle(rawTitle);
}
