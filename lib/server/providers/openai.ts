/**
 * OpenAI backup provider, called with plain fetch (no SDK) through the Responses API.
 *
 * Turned on by BACKUP_LLM_KEY; BACKUP_LLM_MODEL overrides the model (see OPENAI_DEFAULT_MODEL in
 * lib/constants.ts for which docs were checked and when). The key is sent only in the
 * Authorization header to api.openai.com and never appears in logs, errors or responses.
 *
 * The request asks the same question with the same yes and no criteria as Jev, sends the
 * already validated photo as a base64 data URL with low detail, and requires a strict JSON
 * answer `{ "hot_dog_probability": <number> }`. The range 0..1 is stated in the prompt and the
 * schema description and checked here, because strict schemas may not accept minimum/maximum.
 * `temperature` is left out because the docs do not say whether the default model accepts it.
 * Anything that cannot be read as a probability is a provider failure.
 */

import {
  BACKUP_LLM_KEY_ENV_VAR,
  BACKUP_LLM_MODEL_ENV_VAR,
  CONTENT_TYPE_HEADER,
  ERROR_CODE,
  ERROR_MESSAGE,
  HOT_DOG_NO,
  HOT_DOG_QUESTION,
  HOT_DOG_YES,
  HTTP_STATUS,
  JSON_CONTENT_TYPE,
  LOG_EVENT,
  OPENAI_DEFAULT_MODEL,
  OPENAI_IMAGE_DETAIL,
  OPENAI_MAX_OUTPUT_TOKENS,
  OPENAI_PROBABILITY_FIELD,
  OPENAI_REASONING_EFFORT,
  OPENAI_REQUEST_ID_HEADER,
  OPENAI_RESPONSES_URL,
  OPENAI_SCHEMA_NAME,
  PROVIDER,
} from "@/lib/constants";
import { isProbability } from "@/lib/server/probability";
import { ProviderError, type ClassifierProvider, type ProviderAnswer } from "@/lib/server/providers/types";
import { reject } from "@/lib/server/responses";

/** The parts of a Responses API reply this module reads. */
interface ResponsesReply {
  status?: string;
  model?: string;
  output?: Array<{
    type?: string;
    content?: Array<{ type?: string; text?: string }>;
  }>;
}

/**
 * Read the backup settings from the environment.
 *
 * @returns The key and model, or null when BACKUP_LLM_KEY is empty.
 */
function readBackupSettings(): { key: string; model: string } | null {
  try {
    const key = process.env[BACKUP_LLM_KEY_ENV_VAR]?.trim();
    if (!key) {
      return null;
    }
    const model = process.env[BACKUP_LLM_MODEL_ENV_VAR]?.trim() || OPENAI_DEFAULT_MODEL;
    return { key, model };
  } catch {
    return null;
  }
}

/**
 * Whether the backup is configured.
 *
 * @returns True when BACKUP_LLM_KEY is set.
 */
export function isBackupConfigured(): boolean {
  try {
    return readBackupSettings() !== null;
  } catch {
    return false;
  }
}

/**
 * Build the provider failure for a backup problem.
 *
 * @param failureClass - Short class for logs.
 * @param timedOut - True for a timeout, which maps to 504 instead of 502.
 * @returns The error to throw.
 */
function backupFailure(failureClass: string, timedOut = false): ProviderError {
  try {
    return new ProviderError(
      "provider",
      failureClass,
      timedOut
        ? reject(HTTP_STATUS.gatewayTimeout, ERROR_CODE.upstreamTimeout, ERROR_MESSAGE.timeout)
        : reject(HTTP_STATUS.badGateway, ERROR_CODE.upstreamUnavailable, ERROR_MESSAGE.unavailable),
    );
  } catch {
    return new ProviderError(
      "provider",
      failureClass,
      reject(HTTP_STATUS.badGateway, ERROR_CODE.upstreamUnavailable, ERROR_MESSAGE.unavailable),
    );
  }
}

/**
 * Name the failure class for an unsuccessful HTTP status.
 *
 * @param status - HTTP status from OpenAI.
 * @returns "auth", "rate_limited", "server" or "client_error".
 */
function classForStatus(status: number): string {
  try {
    if (status === HTTP_STATUS.unauthorized || status === HTTP_STATUS.forbidden) {
      return "auth";
    }
    if (status === HTTP_STATUS.tooManyRequests) {
      return "rate_limited";
    }
    return status >= HTTP_STATUS.internalServerError ? "server" : "client_error";
  } catch {
    return "server";
  }
}

/**
 * Encode bytes as base64.
 *
 * @param bytes - Photo bytes.
 * @returns Base64 text.
 */
function toBase64(bytes: Uint8Array): string {
  try {
    return Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength).toString("base64");
  } catch {
    return "";
  }
}

/**
 * Build the Responses API request body.
 *
 * @param model - Model id.
 * @param bytes - Photo bytes.
 * @param mimeType - "image/jpeg" or "image/png".
 * @returns The JSON body as an object.
 */
export function buildBackupRequest(model: string, bytes: Uint8Array, mimeType: string): Record<string, unknown> {
  try {
    const prompt = [
      HOT_DOG_QUESTION.replace("`photo`", "the attached photo"),
      `Yes means: ${HOT_DOG_YES}`,
      `No means: ${HOT_DOG_NO}`,
      `Answer with ${OPENAI_PROBABILITY_FIELD}: your probability from 0 to 1 that the answer is yes.`,
    ].join("\n");
    return {
      model,
      input: [
        {
          role: "user",
          content: [
            { type: "input_text", text: prompt },
            { type: "input_image", image_url: `data:${mimeType};base64,${toBase64(bytes)}`, detail: OPENAI_IMAGE_DETAIL },
          ],
        },
      ],
      text: {
        format: {
          type: "json_schema",
          name: OPENAI_SCHEMA_NAME,
          strict: true,
          schema: {
            type: "object",
            properties: {
              [OPENAI_PROBABILITY_FIELD]: {
                type: "number",
                description: "Probability from 0 to 1 that the photo shows a hot dog.",
              },
            },
            required: [OPENAI_PROBABILITY_FIELD],
            additionalProperties: false,
          },
        },
      },
      reasoning: { effort: OPENAI_REASONING_EFFORT },
      max_output_tokens: OPENAI_MAX_OUTPUT_TOKENS,
      store: false,
    };
  } catch (error) {
    throw error;
  }
}

/**
 * Pull the probability out of a Responses API reply: the text of the first `output_text` item of
 * the `message` output, parsed as JSON.
 *
 * @param reply - Parsed reply.
 * @returns The probability, or null when the reply is incomplete or unreadable.
 */
export function readBackupProbability(reply: ResponsesReply): number | null {
  try {
    if (reply?.status !== "completed") {
      return null;
    }
    const message = reply.output?.find(isMessageItem);
    const text = message?.content?.find(isOutputText)?.text;
    if (typeof text !== "string") {
      return null;
    }
    const parsed: unknown = JSON.parse(text);
    if (typeof parsed !== "object" || parsed === null) {
      return null;
    }
    const value = (parsed as Record<string, unknown>)[OPENAI_PROBABILITY_FIELD];
    return isProbability(value) ? value : null;
  } catch {
    return null;
  }
}

/**
 * Check whether an output item is the assistant message.
 *
 * @param item - Output item.
 * @returns True for type "message".
 */
function isMessageItem(item: { type?: string }): boolean {
  try {
    return item?.type === "message";
  } catch {
    return false;
  }
}

/**
 * Check whether a content item is output text.
 *
 * @param item - Content item.
 * @returns True for type "output_text".
 */
function isOutputText(item: { type?: string }): boolean {
  try {
    return item?.type === "output_text";
  } catch {
    return false;
  }
}

/**
 * Create the OpenAI provider.
 *
 * @param key - BACKUP_LLM_KEY.
 * @param model - Model id.
 * @returns The provider.
 */
function createOpenAiProvider(key: string, model: string): ClassifierProvider {
  try {
    return {
      name: PROVIDER.openai,
      /**
       * Ask OpenAI the hot dog question.
       *
       * @param bytes - Validated JPEG or PNG bytes.
       * @param mimeType - Type found from the bytes.
       * @param signal - Cancels the call.
       * @param budgetMs - Longest the call may take.
       * @param photo - Short photo fingerprint for logs.
       * @returns The answer. Throws a ProviderError on failure.
       */
      async classify(bytes, mimeType, signal, budgetMs, photo = ""): Promise<ProviderAnswer> {
        const timeout = AbortSignal.timeout(Math.max(1, Math.floor(budgetMs)));
        try {
          const response = await fetch(OPENAI_RESPONSES_URL, {
            method: "POST",
            headers: { Authorization: `Bearer ${key}`, [CONTENT_TYPE_HEADER]: JSON_CONTENT_TYPE },
            body: JSON.stringify(buildBackupRequest(model, bytes, mimeType)),
            signal: AbortSignal.any([signal, timeout]),
          });
          const requestId = response.headers.get(OPENAI_REQUEST_ID_HEADER) ?? undefined;
          if (!response.ok) {
            await response.body?.cancel().catch(ignoreError);
            const failureClass = classForStatus(response.status);
            console.warn(LOG_EVENT.modelFailed, {
              photo,
              provider: PROVIDER.openai,
              error: failureClass,
              upstreamStatus: response.status,
              upstreamRequestId: requestId,
            });
            throw backupFailure(failureClass);
          }
          const reply = (await response.json()) as ResponsesReply;
          const probability = readBackupProbability(reply);
          if (probability === null) {
            console.error(LOG_EVENT.badAnswer, { photo, provider: PROVIDER.openai, upstreamRequestId: requestId, status: reply?.status });
            throw backupFailure("bad_answer");
          }
          const answer: ProviderAnswer = { probability, provider: PROVIDER.openai, model: reply?.model || model };
          if (requestId) {
            answer.requestId = requestId;
          }
          return answer;
        } catch (error) {
          if (error instanceof ProviderError) {
            throw error;
          }
          if (signal.aborted) {
            throw new ProviderError(
              "aborted",
              "aborted",
              reject(HTTP_STATUS.clientClosedRequest, ERROR_CODE.cancelled, ERROR_MESSAGE.unknown),
            );
          }
          if (timeout.aborted) {
            throw backupFailure("timeout", true);
          }
          throw backupFailure(error instanceof SyntaxError ? "bad_answer" : "connection");
        }
      },
    };
  } catch (error) {
    throw error;
  }
}

/**
 * Ignore a failure to discard a response body that is not read.
 */
function ignoreError(): void {
  try {
    return;
  } catch {
    return;
  }
}

/** The provider and the settings it was built from. */
let providerHolder: { key: string; model: string; provider: ClassifierProvider } | undefined;

/**
 * Return the backup provider, building it on first use or when the settings change.
 *
 * @returns The provider, or null when BACKUP_LLM_KEY is empty.
 */
export function getBackupProvider(): ClassifierProvider | null {
  try {
    const settings = readBackupSettings();
    if (!settings) {
      return null;
    }
    if (providerHolder?.key === settings.key && providerHolder?.model === settings.model) {
      return providerHolder.provider;
    }
    const provider = createOpenAiProvider(settings.key, settings.model);
    providerHolder = { ...settings, provider };
    return provider;
  } catch {
    return null;
  }
}
