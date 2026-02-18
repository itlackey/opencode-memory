# opencode-openmemory

An [OpenCode](https://github.com/opencode-ai/opencode) plugin that integrates [OpenMemory](https://github.com/mem0ai/mem0/tree/main/openmemory) (Mem0) for persistent cross-session memory. The agent remembers project decisions, user preferences, debugging insights, and architectural context across coding sessions.

## How it works

The plugin hooks into the OpenCode lifecycle at multiple points:

| Hook | What it does |
|------|-------------|
| **System prompt injection** | Automatically searches OpenMemory for relevant project context and injects it into every system prompt |
| **Session compaction** | Preserves persistent memories when OpenCode compacts a long session, so cross-session knowledge survives context window reduction |
| **File change tracking** | After file edits, stores lightweight records of modifications for future session awareness |
| **Session lifecycle** | Records session boundaries for continuity tracking |
| **Custom tools** | Exposes `memory_search`, `memory_store`, `memory_list`, `memory_delete`, and `memory_delete_all` for the agent to manage memories directly |

## Prerequisites

A running OpenMemory instance. The quickest way to start one:

```bash
curl -sL https://raw.githubusercontent.com/mem0ai/mem0/main/openmemory/run.sh | \
  OPENAI_API_KEY=your_key bash
```

Or manually with Docker:

```bash
git clone https://github.com/mem0ai/mem0.git
cd mem0/openmemory
make build && make up
```

This starts the OpenMemory API on `http://localhost:8765` and a dashboard UI on `http://localhost:3000`.

Alternatively, use the [hosted Mem0 platform](https://app.mem0.ai) with an API key.

## Installation

### Option 1: npm package (in `opencode.json`)

```json
{
  "$schema": "https://opencode.ai/config.json",
  "plugin": ["opencode-openmemory@latest"]
}
```

### Option 2: Local file reference

```bash
git clone https://github.com/itlackey/opencode-memory.git
cd opencode-memory
npm install && npm run build
```

Then in your project's `opencode.json`:

```json
{
  "plugin": ["file:///absolute/path/to/opencode-memory/dist/index.js"]
}
```

### Option 3: Copy to plugin directory

Build the plugin and copy `dist/index.js` to `.opencode/plugin/` in your project or `~/.config/opencode/plugin/` for global use.

## Configuration

All configuration is via environment variables:

| Variable | Default | Description |
|----------|---------|-------------|
| `OPENMEMORY_API_URL` | `http://localhost:8765` | Base URL of the OpenMemory API |
| `OPENMEMORY_API_KEY` | *(none)* | API key for hosted Mem0 platform |
| `OPENMEMORY_USER_ID` | `opencode` | User ID for scoping memories |
| `OPENMEMORY_HOSTED` | `false` | Set to `true` to use hosted Mem0 API format |

Example `.env`:

```bash
OPENMEMORY_API_URL=http://localhost:8765
OPENMEMORY_USER_ID=alice
```

For hosted Mem0:

```bash
OPENMEMORY_API_URL=https://api.mem0.ai
OPENMEMORY_API_KEY=m0-your-api-key
OPENMEMORY_USER_ID=alice
OPENMEMORY_HOSTED=true
```

## Custom tools

The plugin registers five tools the agent can use:

### `memory_search`

Semantic search across stored memories.

```
query: "What database does this project use?"
limit: 5  (optional, default: 5)
```

### `memory_store`

Persist information for future sessions.

```
content: "This project uses PostgreSQL 16 with pgvector for embeddings"
category: "architecture"  (optional)
```

Categories: `architecture`, `preference`, `decision`, `debugging`, `environment`, `convention`

### `memory_list`

List all stored memories with their IDs.

```
limit: 20  (optional, default: 20)
```

### `memory_delete`

Delete a specific memory by ID.

```
memory_id: "abc-123-def"
```

### `memory_delete_all`

Delete all memories for the current user. Requires confirmation.

```
confirm: "yes"
```

## Lifecycle integration

### System prompt injection (`experimental.chat.system.transform`)

On every interaction, the plugin searches OpenMemory for memories related to the current project name and injects them into the system prompt inside `<openmemory>` tags. This gives the agent automatic awareness of past context without the user needing to repeat information.

### Session compaction (`experimental.session.compacting`)

When OpenCode compacts a long session to fit the context window, the plugin injects persistent memories into the compaction context. This ensures cross-session knowledge is not lost during compaction.

### File change tracking (`tool.execute.after`)

After `edit` or `write` tool executions, the plugin stores a lightweight record of which files were modified. Future sessions can use this context to understand recent project changes.

### Session events (`event`)

When a session is deleted, the plugin records a session boundary marker. This supports continuity tracking across sessions.

## Error handling

The plugin is designed to never crash OpenCode. All OpenMemory API calls are wrapped in error handling — if OpenMemory is unavailable, the plugin silently degrades. The agent continues to function normally without memory features.

## Development

```bash
git clone https://github.com/itlackey/opencode-memory.git
cd opencode-memory
npm install
npm run build       # compile TypeScript
npm run dev         # watch mode
```

### Project structure

```
src/
  index.ts     Main plugin — lifecycle hooks and custom tools
  client.ts    OpenMemory REST API client
  types.ts     TypeScript type definitions
```

## OpenMemory API reference

The plugin communicates with the [OpenMemory REST API](https://docs.mem0.ai/open-source/features/rest-api):

| Operation | Endpoint (self-hosted) | Endpoint (hosted) |
|-----------|----------------------|-------------------|
| Add memory | `POST /add` | `POST /v1/memories/` |
| Search | `POST /search` | `POST /v1/memories/search/` |
| List all | `GET /get_all` | `GET /v1/memories/` |
| Delete one | `DELETE /delete` | `DELETE /v1/memories/{id}/` |
| Delete all | `DELETE /delete_all` | `DELETE /v1/memories/` |

## License

MIT
