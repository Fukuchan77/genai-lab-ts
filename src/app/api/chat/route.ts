// POST /api/chat (spec 003, 2.1, 4.4, 7.1, 7.3). It only hands the request and the Ollama model to
// handleChatRequest, which validates the body, calls the model with the request's abort signal, and logs
// nothing. The route reads no environment variable and names no model ID.
import { handleChatRequest } from "@/lib/ai/chat";
import { createOllamaModel } from "@/lib/ai/ollama";

export async function POST(request: Request): Promise<Response> {
  return handleChatRequest(request, createOllamaModel());
}
