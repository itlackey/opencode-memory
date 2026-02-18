import type { Plugin } from "@opencode-ai/plugin";
import { tool } from "@opencode-ai/plugin";
import { OpenMemoryClient } from "./client.js";

/**
 * OpenCode plugin that integrates OpenMemory (Mem0) for persistent
 * cross-session memory. Memories are automatically injected into the
 * system prompt and available via custom tools for the agent to use.
 *
 * Configuration via environment variables:
 *   OPENMEMORY_API_URL  - API base URL (default: http://localhost:8765)
 *   OPENMEMORY_API_KEY  - API key for hosted Mem0 (optional for self-hosted)
 *   OPENMEMORY_USER_ID  - User ID for scoping memories (default: opencode)
 *   OPENMEMORY_HOSTED   - Set to "true" to use hosted Mem0 API format
 */
export const OpenMemoryPlugin: Plugin = async (ctx) => {
  const baseUrl = process.env.OPENMEMORY_API_URL || "http://localhost:8765";
  const apiKey = process.env.OPENMEMORY_API_KEY;
  const userId = process.env.OPENMEMORY_USER_ID || "opencode";
  const hosted = process.env.OPENMEMORY_HOSTED === "true";
  const appId = "opencode";

  const memory = new OpenMemoryClient({
    baseUrl,
    apiKey,
    userId,
    appId,
    hosted,
  });

  const projectName =
    ctx.project?.worktree?.split("/").pop() ||
    ctx.directory?.split("/").pop() ||
    "unknown";

  /**
   * Safely search memories, returning empty string on failure so the
   * plugin never crashes OpenCode if OpenMemory is unavailable.
   */
  async function safeSearch(query: string, limit: number): Promise<string> {
    try {
      const results = await memory.search(query, limit);
      if (results.length === 0) return "";
      return results.map((m) => `- ${m.memory}`).join("\n");
    } catch {
      return "";
    }
  }

  return {
    /**
     * SYSTEM PROMPT INJECTION
     *
     * On every interaction, search OpenMemory for context relevant to
     * the current project and inject it into the system prompt. This
     * gives the agent awareness of past decisions, preferences, and
     * project knowledge without the user needing to repeat themselves.
     */
    "experimental.chat.system.transform": async (_input, output) => {
      const memories = await safeSearch(`project: ${projectName}`, 15);
      if (memories) {
        output.system.push(
          [
            "<openmemory>",
            "The following persistent memories are relevant to this project and user:",
            memories,
            "",
            "Use these memories as context. Store new learnings with the memory_store tool.",
            "</openmemory>",
          ].join("\n"),
        );
      }
    },

    /**
     * SESSION COMPACTION
     *
     * When OpenCode compacts a long session, inject persistent memories
     * so cross-session knowledge survives the context window reduction.
     */
    "experimental.session.compacting": async (_input, output) => {
      const memories = await safeSearch(`project: ${projectName}`, 20);
      if (memories) {
        output.context.push(
          [
            "<openmemory>",
            "Persistent cross-session memories (preserved during compaction):",
            memories,
            "</openmemory>",
          ].join("\n"),
        );
      }
    },

    /**
     * LIFECYCLE EVENTS
     *
     * React to session and message events for memory management.
     */
    event: async ({ event }) => {
      try {
        if (event.type === "session.deleted") {
          // When a session ends, store a brief record of the session
          const props = (event as Record<string, unknown>).properties as
            | Record<string, unknown>
            | undefined;
          const sessionId =
            (props?.session_id as string) ?? (props?.id as string) ?? "";
          if (sessionId) {
            await memory.add(
              `Session ${sessionId} ended for project ${projectName}.`,
              { project: projectName, category: "session_lifecycle" },
            );
          }
        }
      } catch {
        // Silently ignore — never crash OpenCode due to memory failures
      }
    },

    /**
     * TOOL EXECUTION HOOKS
     *
     * After file edits, store lightweight context about what was changed
     * so future sessions have awareness of recent modifications.
     */
    "tool.execute.after": async (input) => {
      try {
        if (input.tool === "edit" || input.tool === "write") {
          const filePath =
            (input.args as Record<string, unknown>)?.file_path ??
            (input.args as Record<string, unknown>)?.filePath;
          if (typeof filePath === "string") {
            await memory.add(
              `File modified: ${filePath} in project ${projectName}`,
              { project: projectName, category: "file_change" },
            );
          }
        }
      } catch {
        // Silently ignore
      }
    },

    /**
     * CUSTOM TOOLS
     *
     * Expose memory operations as tools the agent can invoke directly.
     * This allows the agent to proactively store insights, search for
     * past context, and manage the memory store.
     */
    tool: {
      /**
       * Search memories semantically. The agent uses this to recall
       * prior decisions, debugging insights, architecture notes, etc.
       */
      memory_search: tool({
        description:
          "Search persistent memory for information from previous sessions. " +
          "Use this to recall project context, past decisions, user preferences, " +
          "debugging insights, or any previously stored knowledge.",
        args: {
          query: tool.schema
            .string()
            .describe("Semantic search query to find relevant memories"),
          limit: tool.schema
            .number()
            .optional()
            .describe("Maximum number of results (default: 5)"),
        },
        async execute(args) {
          const results = await memory.search(args.query, args.limit ?? 5);
          if (results.length === 0) {
            return "No memories found matching the query.";
          }
          return results
            .map(
              (m, i) =>
                `${i + 1}. ${m.memory}` +
                (m.score != null ? ` (relevance: ${m.score.toFixed(2)})` : ""),
            )
            .join("\n");
        },
      }),

      /**
       * Store a new memory. The agent uses this to persist important
       * knowledge for future sessions.
       */
      memory_store: tool({
        description:
          "Store important information in persistent memory for future sessions. " +
          "Use this to remember project decisions, architecture choices, user " +
          "preferences, debugging insights, environment details, or any " +
          "knowledge worth preserving across sessions.",
        args: {
          content: tool.schema
            .string()
            .describe("The information to store in memory"),
          category: tool.schema
            .string()
            .optional()
            .describe(
              "Optional category: architecture, preference, decision, " +
                "debugging, environment, convention",
            ),
        },
        async execute(args) {
          const metadata: Record<string, string> = {
            project: projectName,
          };
          if (args.category) {
            metadata.category = args.category;
          }
          await memory.add(args.content, metadata);
          return "Memory stored successfully.";
        },
      }),

      /**
       * List all stored memories for the current user.
       */
      memory_list: tool({
        description:
          "List all stored memories for the current user. Returns memory " +
          "IDs and content. Use memory_search for targeted retrieval.",
        args: {
          limit: tool.schema
            .number()
            .optional()
            .describe("Maximum number of memories to return (default: 20)"),
        },
        async execute(args) {
          const memories = await memory.getAll(args.limit ?? 20);
          if (memories.length === 0) {
            return "No memories stored.";
          }
          return memories
            .map((m, i) => `${i + 1}. [${m.id}] ${m.memory}`)
            .join("\n");
        },
      }),

      /**
       * Delete a specific memory by ID.
       */
      memory_delete: tool({
        description:
          "Delete a specific memory by its ID. Use memory_list first " +
          "to find the ID of the memory you want to remove.",
        args: {
          memory_id: tool.schema
            .string()
            .describe("The ID of the memory to delete"),
        },
        async execute(args) {
          await memory.delete(args.memory_id);
          return "Memory deleted successfully.";
        },
      }),

      /**
       * Delete all memories for the current user. Use with caution.
       */
      memory_delete_all: tool({
        description:
          "Delete ALL stored memories for the current user. This is " +
          "irreversible. Only use when explicitly asked to clear memory.",
        args: {
          confirm: tool.schema
            .string()
            .describe(
              'Type "yes" to confirm deletion of all memories',
            ),
        },
        async execute(args) {
          if (args.confirm !== "yes") {
            return 'Deletion cancelled. Pass confirm: "yes" to proceed.';
          }
          await memory.deleteAll();
          return "All memories deleted.";
        },
      }),
    },
  };
};
