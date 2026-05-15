import OpenAI from 'openai';
import { z } from 'zod';
import { zodToJsonSchema } from 'zod-to-json-schema';
import { getAiProviderConfig, type AiProvider, type UserAiConfigOverride } from './ai-provider.config.js';

function sanitizeJson(raw: string): string {
  const trimmed = raw.trim();
  const fenceMatch = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  return fenceMatch ? fenceMatch[1].trim() : trimmed;
}

/**
 * Asks the LLM to reformat raw tool arguments to match the expected schema.
 * Only called when Zod validation fails — adds one extra LLM call but prevents
 * tool crashes caused by null optionals, wrong field names, or wrong types.
 */
export async function repairToolArgs(
  toolName: string,
  rawArgs: string,
  schema: z.ZodTypeAny,
  preferredProvider?: AiProvider,
  signal?: AbortSignal,
  userConfig?: UserAiConfigOverride
): Promise<string | null> {
  const config = getAiProviderConfig(process.env, preferredProvider, userConfig);
  const client = new OpenAI({
    apiKey: config.apiKey,
    baseURL: config.baseURL,
    defaultHeaders: config.defaultHeaders,
  });

  const schemaJson = JSON.stringify(
    zodToJsonSchema(schema, { $refStrategy: 'none' }),
    null,
    0
  );

  const systemPrompt = [
    `You extract and normalize JSON arguments for the tool "${toolName}".`,
    'Fix field names, remove null values for optional fields, and coerce types to match the schema.',
    'Return only a single valid JSON object. No explanation, no markdown.',
  ].join(' ');

  const userPrompt = [
    `Schema: ${schemaJson}`,
    `Raw args: ${rawArgs}`,
    'Return the corrected JSON object only.',
  ].join('\n\n');

  try {
    const completion = await client.chat.completions.create(
      {
        model: config.model,
        temperature: 0,
        max_tokens: 512,
        response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userPrompt },
        ],
      },
      { signal }
    );

    const content = completion.choices[0]?.message?.content?.trim();
    if (!content) return null;

    JSON.parse(sanitizeJson(content));
    return sanitizeJson(content);
  } catch {
    // response_format not supported — retry without it
    try {
      const completion = await client.chat.completions.create(
        {
          model: config.model,
          temperature: 0,
          max_tokens: 512,
          messages: [
            { role: 'system', content: systemPrompt },
            { role: 'user', content: userPrompt },
          ],
        },
        { signal }
      );

      const content = completion.choices[0]?.message?.content?.trim();
      if (!content) return null;

      const cleaned = sanitizeJson(content);
      JSON.parse(cleaned);
      return cleaned;
    } catch {
      return null;
    }
  }
}
