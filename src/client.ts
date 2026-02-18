import type {
  OpenMemoryConfig,
  Memory,
  AddMemoryResponse,
  SearchMemoryResponse,
  GetAllMemoriesResponse,
} from "./types.js";

/**
 * HTTP client for the OpenMemory (Mem0) REST API.
 *
 * Supports both self-hosted OpenMemory and hosted Mem0 platform endpoints.
 * All methods are resilient to failures — callers should handle errors
 * at the plugin level to avoid crashing OpenCode.
 */
export class OpenMemoryClient {
  private config: OpenMemoryConfig;

  constructor(config: OpenMemoryConfig) {
    this.config = config;
  }

  private get headers(): Record<string, string> {
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
    };
    if (this.config.apiKey) {
      headers["Authorization"] = `Token ${this.config.apiKey}`;
    }
    return headers;
  }

  /**
   * Store a new memory. The OpenMemory backend automatically extracts
   * and deduplicates facts from the provided content.
   */
  async add(
    content: string,
    metadata?: Record<string, string>,
  ): Promise<AddMemoryResponse> {
    const url = this.config.hosted
      ? `${this.config.baseUrl}/v1/memories/`
      : `${this.config.baseUrl}/add`;

    const body = this.config.hosted
      ? {
          messages: [{ role: "user", content }],
          user_id: this.config.userId,
          metadata: { ...metadata, app_id: this.config.appId },
        }
      : {
          data: content,
          user_id: this.config.userId,
          metadata: { ...metadata, app_id: this.config.appId },
        };

    const response = await fetch(url, {
      method: "POST",
      headers: this.headers,
      body: JSON.stringify(body),
    });

    if (!response.ok) {
      const text = await response.text().catch(() => "");
      throw new Error(
        `OpenMemory add failed: ${response.status} ${response.statusText} ${text}`,
      );
    }

    return response.json() as Promise<AddMemoryResponse>;
  }

  /**
   * Semantically search stored memories.
   * Returns results ranked by relevance score.
   */
  async search(query: string, limit = 5): Promise<Memory[]> {
    const url = this.config.hosted
      ? `${this.config.baseUrl}/v1/memories/search/`
      : `${this.config.baseUrl}/search`;

    const body = {
      query,
      user_id: this.config.userId,
      limit,
    };

    const response = await fetch(url, {
      method: "POST",
      headers: this.headers,
      body: JSON.stringify(body),
    });

    if (!response.ok) {
      const text = await response.text().catch(() => "");
      throw new Error(
        `OpenMemory search failed: ${response.status} ${response.statusText} ${text}`,
      );
    }

    const data = (await response.json()) as SearchMemoryResponse;
    return data.results ?? [];
  }

  /**
   * Retrieve all memories for the configured user, up to the given limit.
   */
  async getAll(limit = 20): Promise<Memory[]> {
    const params = new URLSearchParams({
      user_id: this.config.userId,
      limit: String(limit),
    });

    const url = this.config.hosted
      ? `${this.config.baseUrl}/v1/memories/?${params}`
      : `${this.config.baseUrl}/get_all?${params}`;

    const response = await fetch(url, {
      method: "GET",
      headers: this.headers,
    });

    if (!response.ok) {
      const text = await response.text().catch(() => "");
      throw new Error(
        `OpenMemory getAll failed: ${response.status} ${response.statusText} ${text}`,
      );
    }

    const data = (await response.json()) as GetAllMemoriesResponse;
    return Array.isArray(data) ? data : data.results ?? [];
  }

  /**
   * Delete a specific memory by its ID.
   */
  async delete(memoryId: string): Promise<void> {
    const url = this.config.hosted
      ? `${this.config.baseUrl}/v1/memories/${encodeURIComponent(memoryId)}/`
      : `${this.config.baseUrl}/delete?memory_id=${encodeURIComponent(memoryId)}`;

    const response = await fetch(url, {
      method: "DELETE",
      headers: this.headers,
    });

    if (!response.ok) {
      const text = await response.text().catch(() => "");
      throw new Error(
        `OpenMemory delete failed: ${response.status} ${response.statusText} ${text}`,
      );
    }
  }

  /**
   * Delete all memories for the configured user.
   */
  async deleteAll(): Promise<void> {
    const url = this.config.hosted
      ? `${this.config.baseUrl}/v1/memories/`
      : `${this.config.baseUrl}/delete_all?user_id=${encodeURIComponent(this.config.userId)}`;

    const response = await fetch(url, {
      method: "DELETE",
      headers: this.headers,
      body: this.config.hosted
        ? JSON.stringify({ user_id: this.config.userId })
        : undefined,
    });

    if (!response.ok) {
      const text = await response.text().catch(() => "");
      throw new Error(
        `OpenMemory deleteAll failed: ${response.status} ${response.statusText} ${text}`,
      );
    }
  }
}
