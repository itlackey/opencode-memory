/**
 * Configuration for connecting to an OpenMemory API instance.
 */
export interface OpenMemoryConfig {
  /** Base URL for the OpenMemory API (e.g., http://localhost:8765) */
  baseUrl: string;
  /** API key for hosted Mem0 platform. Not required for self-hosted. */
  apiKey?: string;
  /** User ID for scoping memories */
  userId: string;
  /** App identifier sent as metadata */
  appId: string;
  /** Use hosted Mem0 API format (api.mem0.ai) instead of self-hosted OpenMemory */
  hosted: boolean;
}

/**
 * A single memory record returned by the OpenMemory API.
 */
export interface Memory {
  id: string;
  memory: string;
  user_id?: string;
  score?: number;
  metadata?: Record<string, unknown>;
  created_at?: string;
  updated_at?: string;
}

/**
 * Response from the add memory endpoint.
 */
export interface AddMemoryResponse {
  results?: Array<{
    id: string;
    memory: string;
    event: string;
  }>;
}

/**
 * Response from the search memory endpoint.
 */
export interface SearchMemoryResponse {
  results: Memory[];
}

/**
 * Response from the get all memories endpoint.
 * Self-hosted returns an array directly; hosted wraps in { results }.
 */
export type GetAllMemoriesResponse = Memory[] | { results: Memory[] };
