---
title: Convex Rules
description: Guidelines and best practices for building Convex projects, including database schema design, queries, mutations, and real-world examples
author: Convex team
category: convex
examples:
  - Convex best practices
---
# Convex Guidelines

**Last Updated**: 2026-12-25

For platform limits, scaling patterns, OCC mitigation, pagination loops, and
`@convex-dev/aggregate`, see `convex-limits-best-practices`. For TypeScript
lint/formatting conventions (including array type syntax), see
`typescript-lint-format-rules`. Before installing or upgrading Convex or other npm
dependencies, follow the 14-day cool-off and lockfile rules in `supply-chain-hardening`.

## Function Guidelines

### New function syntax

- ALWAYS use the new function syntax for Convex functions.
  For example:

```typescript
import { query } from './_generated/server';
import { v } from 'convex/values';

export const f = query({
  args: {},
  returns: v.null(),
  handler: async (ctx, args) => {
    // Function body
    return null;
  },
});
```

### HTTP endpoint syntax

- HTTP endpoints are defined in `convex/http.ts` and require an `httpAction` wrapper,
  and the router must be exported as default:

```typescript
import { httpRouter } from 'convex/server';
import { httpAction } from './_generated/server';

const http = httpRouter();

http.route({
  path: '/echo',
  method: 'POST',
  handler: httpAction(async (ctx, req) => {
    const body = await req.bytes();
    return new Response(body, { status: 200 });
  }),
});

export default http;
```

- HTTP endpoints are always registered at the exact path you specify in the `path`
  field. For example, if you specify `/api/someRoute`, the endpoint will be registered at
  `/api/someRoute`.

### Validators

- Below is an example of an array validator:

```typescript
import { mutation } from './_generated/server';
import { v } from 'convex/values';

export const updateArray = mutation({
  args: {
    simpleArray: v.array(v.union(v.string(), v.number())),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    // ...
    return null;
  },
});
```

- Below is an example of a schema with validators that codify a discriminated union
  type:

```typescript
import { defineSchema, defineTable } from 'convex/server';
import { v } from 'convex/values';

export default defineSchema({
  results: defineTable(
    v.union(
      v.object({
        kind: v.literal('error'),
        errorMessage: v.string(),
      }),
      v.object({
        kind: v.literal('success'),
        value: v.number(),
      }),
    ),
  ),
});
```

- Always use the `v.null()` validator when returning a null value.
  Below is an example query that returns a null value:

```typescript
import { query } from './_generated/server';
import { v } from 'convex/values';

export const exampleQuery = query({
  args: {},
  returns: v.null(),
  handler: async (ctx, args) => {
    console.log('This query returns a null value');
    return null;
  },
});
```

- Here are the valid Convex types along with their respective validators:

| Convex Type | TS/JS Type | Example Usage | Validator | Notes |
| --- | --- | --- | --- | --- |
| Id | `Id<TableName>` (string) | `doc._id` | `v.id(tableName)` | Opaque typed document identifier for a specific table. |
| Null | `null` | `null` | `v.null()` | JavaScript’s `undefined` is not a valid Convex value. Functions that return `undefined` or do not return will return `null` when called from a client. Use `null` instead. |
| Nullable | `T \| null` | `null` or value | `v.nullable(validator)` | Shorthand for `v.union(validator, v.null())`; field must be present (unlike `v.optional()`). |
| Int64 | `bigint` | `3n` | `v.int64()` | Supports BigInts between `-2^63` and `2^63 - 1`. |
| Float64 | `number` | `3.1` | `v.number()` or `v.float64()` | `v.number()` is an alias for `v.float64()`. Supports all IEEE-754 double-precision floats (`NaN` and `Infinity` are JSON-serialized as strings). |
| Boolean | `boolean` | `true` | `v.boolean()` | Standard boolean value. |
| String | `string` | `"abc"` | `v.string()` | Stored as UTF-8; must be valid Unicode and smaller than the 1 MiB document size limit when UTF-8 encoded. |
| Bytes | `ArrayBuffer` | `new ArrayBuffer(8)` | `v.bytes()` | First-class byte strings passed as `ArrayBuffer`; must be smaller than the 1 MiB document size limit. |
| Array | `T[]` | `[1, 3.2, "abc"]` | `v.array(values)` | Arrays can have at most 8,192 elements. |
| Object | `Record` / interface | `{ a: "abc" }` | `v.object({ property: value })` | Plain old JavaScript objects only (no custom prototypes). At most 1,024 entries; field names must be nonempty and not start with `$` or `_`. |
| Record | `Record<K, V>` | `{ a: "1", b: "2" }` | `v.record(keys, values)` | Dynamic-key objects at runtime. Keys must be ASCII, nonempty, and not start with `$` or `_`. |

### Function registration

- Use `internalQuery`, `internalMutation`, and `internalAction` to register internal
  functions. These functions are private and aren’t part of an app’s API. They can only
  be called by other Convex functions.
  These functions are always imported from `./_generated/server`.

- Use `query`, `mutation`, and `action` to register public functions.
  These functions are part of the public API and are exposed to the public Internet.
  Do NOT use `query`, `mutation`, or `action` to register sensitive internal functions
  that should be kept private.

- You CANNOT register a function through the `api` or `internal` objects.

- ALWAYS include argument and return validators for all Convex functions.
  This includes all of `query`, `internalQuery`, `mutation`, `internalMutation`,
  `action`, and `internalAction`. If a function doesn’t return anything, include
  `returns: v.null()` as its output validator and return `null`.

- If the JavaScript implementation of a Convex function doesn’t have a return value, it
  implicitly returns `null`.

### Function calling

- **Within the same app’s queries and mutations**, share read/write logic using plain
  TypeScript helper functions that accept `QueryCtx` or `MutationCtx` as a parameter—do
  NOT call your own app’s queries or mutations via `ctx.runQuery` / `ctx.runMutation`,
  which adds validation and isolated-context overhead for no benefit.

- **Use `ctx.runQuery` and `ctx.runMutation`** in these specific cases:
  - Calling queries or mutations from actions or HTTP actions.
  - Calling across **Convex Component** boundaries (`components.<name>.*`) from queries,
    mutations, or actions.
  - Explicitly isolating a **sub-transaction** inside a mutation (when you want a thrown
    error in the callee to roll back only the callee’s writes without aborting the outer
    mutation).

- **Use `ctx.runAction`** from an action ONLY when you need to cross runtimes (e.g., V8
  to Node.js) or cross a Convex Component boundary.
  Otherwise, extract the shared code into a plain TypeScript helper function and call it
  directly.

- Try to use as few calls from actions to queries and mutations as possible.
  Queries and mutations are transactions, so splitting logic across multiple calls from
  an action introduces the risk of race conditions.

- `ctx.runQuery`, `ctx.runMutation`, and `ctx.runAction` take a `FunctionReference`. Do
  NOT pass the callee function object directly.

- When using `ctx.runQuery`, `ctx.runMutation`, or `ctx.runAction` to call a function in
  the same file, specify an explicit type annotation on the return value to work around
  TypeScript circularity limitations.
  For example:

```typescript
import { v } from 'convex/values';
import { api } from './_generated/api';
import { action, query } from './_generated/server';

export const f = query({
  args: { name: v.string() },
  returns: v.string(),
  handler: async (ctx, args) => {
    return 'Hello ' + args.name;
  },
});

export const g = action({
  args: {},
  returns: v.null(),
  handler: async (ctx, args) => {
    const result: string = await ctx.runQuery(api.example.f, { name: 'Bob' });
    console.log(result);
    return null;
  },
});
```

### Function references

- Function references are pointers to registered Convex functions.

- Use the `api` object defined by the framework in `convex/_generated/api.ts` to call
  public functions registered with `query`, `mutation`, or `action`.

- Use the `internal` object defined by the framework in `convex/_generated/api.ts` to
  call internal (or private) functions registered with `internalQuery`,
  `internalMutation`, or `internalAction`.

- Convex uses file-based routing, so a public function defined in `convex/example.ts`
  named `f` has a function reference of `api.example.f`.

- A private function defined in `convex/example.ts` named `g` has a function reference
  of `internal.example.g`.

- Functions can also be registered within directories nested within the `convex/`
  folder. For example, a public function `h` defined in `convex/messages/access.ts` has a
  function reference of `api.messages.access.h`.

### API design

- Convex uses file-based routing, so thoughtfully organize files with public query,
  mutation, or action functions within the `convex/` directory.

- Use `query`, `mutation`, and `action` to define public functions.

- Use `internalQuery`, `internalMutation`, and `internalAction` to define private,
  internal functions.

### Pagination

- Paginated queries return a list of results in incremental pages.

- Define a paginated query using `paginationOptsValidator` and
  `paginationResultValidator` from `convex/server`, querying via an index (not
  `.filter()`):

```ts
import { paginationOptsValidator, paginationResultValidator } from 'convex/server';
import { v } from 'convex/values';
import { query } from './_generated/server';

const messageValidator = v.object({
  _id: v.id('messages'),
  _creationTime: v.number(),
  author: v.string(),
  body: v.string(),
});

export const listWithExtraArg = query({
  args: { paginationOpts: paginationOptsValidator, author: v.string() },
  returns: paginationResultValidator(messageValidator),
  handler: async (ctx, args) => {
    return await ctx.db
      .query('messages')
      .withIndex('by_author', (q) => q.eq('author', args.author))
      .order('desc')
      .paginate(args.paginationOpts);
  },
});
```

Note: `paginationOpts` is an object with the following core properties:

- `numItems`: the maximum number of documents to return (`v.number()`).
- `cursor`: the cursor to use to fetch the next page of documents
  (`v.union(v.string(), v.null())`).

A query that ends in `.paginate()` returns an object with these properties:

- `page`: array of documents that you fetched.
- `isDone`: boolean indicating whether this is the last page of documents.
- `continueCursor`: string cursor to fetch the next page (always a non-null `string`,
  even when `isDone` is `true`—always terminate pagination loops on `isDone`, never
  `continueCursor !== null`; see `convex-limits-best-practices`).

## Validator Guidelines

- `v.bigint()` is deprecated for representing signed 64-bit integers.
  Use `v.int64()` instead.

- Use `v.float64()` or its alias `v.number()` for floating-point numbers, and
  `v.nullable(validator)` as shorthand for `v.union(validator, v.null())`.

- Use `v.record()` for defining a record type.
  `v.map()` and `v.set()` are not supported.

## Schema Guidelines

- Always define your schema in `convex/schema.ts`.

- Always import the schema definition functions (`defineSchema`, `defineTable`) from
  `convex/server`.

- System fields are automatically added to all documents and are prefixed with an
  underscore. The two system fields added to all documents are `_creationTime`
  (`v.number()`) and `_id` (`v.id(tableName)`).

- Always include all index fields in the index name.
  For example, if an index is defined as `['field1', 'field2']`, the index name should
  be `'by_field1_and_field2'`.

- Index fields must be queried in the same order they are defined.
  If you want to be able to query by `field1` then `field2` and by `field2` then
  `field1`, you must create separate indexes.

## TypeScript Guidelines

- Use the helper TypeScript type `Id` imported from `./_generated/dataModel` to get the
  type of the ID for a given table.
  For example, if there is a table called `users`, use `Id<'users'>`.

- If you need to define a `Record`, provide both the key and value types.
  For example, a validator `v.record(v.id('users'), v.string())` has the type
  `Record<Id<'users'>, string>`. Below is an example using `Record` with an `Id` type in
  a query:

```ts
import { v } from 'convex/values';
import { Id } from './_generated/dataModel';
import { query } from './_generated/server';

export const exampleQuery = query({
  args: { userIds: v.array(v.id('users')) },
  returns: v.record(v.id('users'), v.string()),
  handler: async (ctx, args) => {
    const idToUsername: Record<Id<'users'>, string> = {};
    for (const userId of args.userIds) {
      const user = await ctx.db.get('users', userId);
      if (user) {
        idToUsername[user._id] = user.username;
      }
    }

    return idToUsername;
  },
});
```

- Be strict with types, particularly around IDs of documents.
  For example, if a function takes an ID for a document in the `users` table, accept
  `Id<'users'>` rather than `string`.

- Always use `as const` for string literals in discriminated union types.

- Follow `typescript-lint-format-rules` for general TypeScript style (including array
  syntax `T[]` vs. `Array<T>`).

- When typing a `Record`, explicitly annotate the key and value types:
  `const record: Record<KeyType, ValueType> = { ... };`

- Always add `@types/node` to your `package.json` when using any Node.js built-in
  modules.

## Full Text Search Guidelines

- A query for “10 messages in channel `#general` that best match the query `hello hi` in
  their body” looks like:

```ts
const messages = await ctx.db
  .query('messages')
  .withSearchIndex('search_body', (q) =>
    q.search('body', 'hello hi').eq('channel', '#general'),
  )
  .take(10);
```

## Database Access and Query Guidelines

### Explicit table-name `ctx.db.*` signatures (Convex 1.31.0+)

- ALWAYS pass the explicit table name as the first argument to single-document database
  methods (introduced in Convex 1.31.0; the 1-argument form is legacy compatibility
  only):
  - `ctx.db.get('users', userId)`
  - `ctx.db.patch('users', userId, { name: 'Alice' })`
  - `ctx.db.replace('users', userId, { name: 'Alice', email: 'alice@example.com' })`
  - `ctx.db.delete('users', userId)`
  - `ctx.db.system.get('_storage', fileId)` (and `'_scheduled_functions'`)
- Passing the table name catches table-ID mismatches at both compile time and runtime.

### Query Guidelines

- Do NOT use `.filter()` in queries.
  Instead, define an index in the schema and use `.withIndex()`.

- Convex queries do NOT support `.delete()`. For **small, bounded** result sets, you can
  `.collect()` the rows, iterate over them, and call
  `ctx.db.delete('tableName', row._id)` on each result.
  For **large or unbounded** tables, never use `.collect()`—delete in bounded batches
  with `.take(batchSize)` and reschedule remaining work with
  `ctx.scheduler.runAfter(0, ...)` so each mutation stays well within transaction
  read/write limits (see `convex-limits-best-practices`).

- Use `.unique()` to get a single document from a query.
  This method throws an error if multiple documents match the query.

- When using async iteration, do not call `.collect()` or `.take(n)` on the query; use
  `for await (const row of query)` directly.

### Ordering

- By default, Convex returns documents in ascending `_creationTime` order.

- Use `.order('asc')` or `.order('desc')` to pick ascending or descending order.
  If unspecified, it defaults to ascending.

- Document queries that use indexes are ordered by the index columns and avoid full
  table scans.

## Mutation Guidelines

- Use `ctx.db.replace('tableName', id, doc)` to fully replace an existing document.
  This method throws an error if the document does not exist.

- Use `ctx.db.patch('tableName', id, partial)` to shallow-merge updates into an existing
  document. This method throws an error if the document does not exist.

## Action Guidelines

- Always add `"use node";` to the top of files containing actions that use Node.js
  built-in modules. Files with `"use node";` may only contain actions (not queries or
  mutations).

- Never use `ctx.db` inside an action.
  Actions don’t have direct access to the database; use `ctx.runQuery` and
  `ctx.runMutation` instead.

- Below is an example of the syntax for an action:

```ts
import { v } from 'convex/values';
import { action } from './_generated/server';

export const exampleAction = action({
  args: {},
  returns: v.null(),
  handler: async (ctx, args) => {
    console.log('This action does not return anything');
    return null;
  },
});
```

## Scheduling Guidelines

### Cron guidelines

- `crons.interval`, `crons.cron`, `crons.hourly`, `crons.daily`, and `crons.weekly` are
  all supported. When using wall-clock schedules (`cron`, `hourly`, `daily`, `weekly`),
  avoid minute `:00` (top of the hour) to prevent thundering-herd spikes—pick an offset
  minute (e.g., `{ minuteUTC: 17 }`), or omit the schedule object on `crons.hourly` so
  Convex picks a spread minute automatically.

- All cron methods take a `FunctionReference`. Do NOT pass the function object directly.

- Define crons by declaring the top-level `crons` object, registering schedules on it,
  and exporting it as default.
  Every function referenced via `internal.crons.*` must be exported:

```ts
import { cronJobs } from 'convex/server';
import { v } from 'convex/values';
import { internal } from './_generated/api';
import { internalAction } from './_generated/server';

export const empty = internalAction({
  args: {},
  returns: v.null(),
  handler: async (ctx, args) => {
    console.log('empty');
    return null;
  },
});

const crons = cronJobs();

// Run `internal.crons.empty` every two hours.
crons.interval('delete inactive users', { hours: 2 }, internal.crons.empty, {});

export default crons;
```

- You can register Convex functions within `convex/crons.ts` just like any other file,
  provided they are exported.

- If a cron calls an internal function, always import `internal` from
  `'./_generated/api'`, even if the internal function is defined in the same file.

## File Storage Guidelines

- Convex includes file storage for large files like images, videos, and PDFs.

- `ctx.storage.getUrl()` returns a signed URL for a given file, or `null` if the file
  doesn’t exist.

- Do NOT use the deprecated `ctx.storage.getMetadata` call for loading a file’s
  metadata. Instead, query the `_storage` system table using
  `ctx.db.system.get('_storage', fileId)`:

```ts
import { v } from 'convex/values';
import { Id } from './_generated/dataModel';
import { query } from './_generated/server';

type FileMetadata = {
  _id: Id<'_storage'>;
  _creationTime: number;
  contentType?: string;
  sha256: string;
  size: number;
};

export const exampleQuery = query({
  args: { fileId: v.id('_storage') },
  returns: v.null(),
  handler: async (ctx, args) => {
    const metadata: FileMetadata | null = await ctx.db.system.get(
      '_storage',
      args.fileId,
    );
    console.log(metadata);
    return null;
  },
});
```

- Convex storage stores items as `Blob` objects.
  Convert items to/from a `Blob` when reading or writing storage directly in actions.

## Examples

### Example: chat-app

#### Task

```
Create a real-time chat application backend with AI responses. The app should:
- Allow creating users with names
- Support multiple chat channels
- Enable users to send messages to channels
- Automatically generate AI responses to user messages
- Show recent message history

The backend should provide APIs for:
1. User management (creation)
2. Channel management (creation)
3. Message operations (sending, listing)
4. AI response generation using OpenAI's gpt-4o

Messages should be stored with their channel, author, and content. The system should
maintain message order and limit history display to the 10 most recent messages per
channel.
```

#### Analysis

1. **Task Requirements Summary**:
   - Build a real-time chat backend with AI integration
   - Support user creation and channel-based conversations
   - Store and retrieve messages with proper ordering
   - Generate AI responses automatically from chronological conversation context

2. **Main Components Needed**:
   - Database tables: `users`, `channels`, `messages`
   - Public APIs for user/channel management and message handling (`convex/chat.ts`)
   - Internal AI response generation and chronological context loading

3. **Public API and Internal Functions Design** (`convex/chat.ts`):

   Public Mutations:
   - `createUser`: args `{ name: v.string() }`, returns `v.id('users')` — create a new
     user with a given name.
   - `createChannel`: args `{ name: v.string() }`, returns `v.id('channels')` — create a
     new channel with a given name.
   - `sendMessage`: args
     `{ channelId: v.id('channels'), authorId: v.id('users'), content: v.string() }`,
     returns `v.null()` — store a message and schedule `internal.chat.generateResponse`.

   Public Queries:
   - `listMessages`: args `{ channelId: v.id('channels') }`, returns
     `v.array(v.object({ _id: v.id('messages'), _creationTime: v.number(), channelId: v.id('channels'), authorId: v.optional(v.id('users')), content: v.string() }))`
     — list the 10 most recent messages in descending creation order.

   Internal Functions:
   - `generateResponse` (`internalAction`): args `{ channelId: v.id('channels') }`,
     returns `v.null()` — load context, call OpenAI `gpt-4o`, and write the response.
   - `loadContext` (`internalQuery`): args `{ channelId: v.id('channels') }`, returns
     `v.array(v.object({ role: v.union(v.literal('user'), v.literal('assistant')), content: v.string() }))`
     — load the 10 most recent messages reversed into chronological (oldest → newest)
     order for the chat completion API.
   - `writeAgentResponse` (`internalMutation`): args
     `{ channelId: v.id('channels'), content: v.string() }`, returns `v.null()` — insert
     the assistant reply into `messages`.

4. **Schema Design** (`convex/schema.ts`):
   - `users`: `{ name: v.string() }`, no custom indexes
   - `channels`: `{ name: v.string() }`, no custom indexes
   - `messages`:
     `{ channelId: v.id('channels'), authorId: v.optional(v.id('users')), content: v.string() }`,
     index `by_channel: ['channelId']`

5. **Background Processing**:
   - AI response generation runs asynchronously after each user message via
     `ctx.scheduler.runAfter(0, internal.chat.generateResponse, ...)`.
   - The `OpenAI` client is instantiated inside the action handler (never at module top
     level) so `convex deploy` module analysis succeeds without runtime secrets.

#### Implementation

##### package.json

> Resolve exact package versions with a 14-day release cool-off and `--ignore-scripts`
> per `supply-chain-hardening`; `convex` `>= 1.31.0` is required for 2-argument
> `ctx.db.*` calls.

```json
{
  "name": "chat-app",
  "description": "This example shows how to build a chat app without authentication.",
  "version": "1.0.0",
  "dependencies": {
    "convex": "^1.31.0",
    "openai": "^4.104.0"
  },
  "devDependencies": {
    "typescript": "^5.8.0"
  }
}
```

##### tsconfig.json

```json
{
  "compilerOptions": {
    "target": "ESNext",
    "lib": ["DOM", "DOM.Iterable", "ESNext"],
    "skipLibCheck": true,
    "allowSyntheticDefaultImports": true,
    "strict": true,
    "forceConsistentCasingInFileNames": true,
    "module": "ESNext",
    "moduleResolution": "Bundler",
    "resolveJsonModule": true,
    "isolatedModules": true,
    "allowImportingTsExtensions": true,
    "noEmit": true,
    "jsx": "react-jsx"
  },
  "exclude": ["convex"],
  "include": ["**/src/**/*.tsx", "**/src/**/*.ts", "vite.config.ts"]
}
```

##### convex/chat.ts

```typescript
import { v } from 'convex/values';
import OpenAI from 'openai';
import { internal } from './_generated/api';
import {
  internalAction,
  internalMutation,
  internalQuery,
  mutation,
  query,
} from './_generated/server';

/**
 * Create a user with a given name.
 */
export const createUser = mutation({
  args: {
    name: v.string(),
  },
  returns: v.id('users'),
  handler: async (ctx, args) => {
    return await ctx.db.insert('users', { name: args.name });
  },
});

/**
 * Create a channel with a given name.
 */
export const createChannel = mutation({
  args: {
    name: v.string(),
  },
  returns: v.id('channels'),
  handler: async (ctx, args) => {
    return await ctx.db.insert('channels', { name: args.name });
  },
});

/**
 * List the 10 most recent messages from a channel in descending creation order.
 */
export const listMessages = query({
  args: {
    channelId: v.id('channels'),
  },
  returns: v.array(
    v.object({
      _id: v.id('messages'),
      _creationTime: v.number(),
      channelId: v.id('channels'),
      authorId: v.optional(v.id('users')),
      content: v.string(),
    }),
  ),
  handler: async (ctx, args) => {
    return await ctx.db
      .query('messages')
      .withIndex('by_channel', (q) => q.eq('channelId', args.channelId))
      .order('desc')
      .take(10);
  },
});

/**
 * Send a message to a channel and schedule a response from the AI.
 */
export const sendMessage = mutation({
  args: {
    channelId: v.id('channels'),
    authorId: v.id('users'),
    content: v.string(),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const channel = await ctx.db.get('channels', args.channelId);
    if (!channel) {
      throw new Error('Channel not found');
    }
    const user = await ctx.db.get('users', args.authorId);
    if (!user) {
      throw new Error('User not found');
    }
    await ctx.db.insert('messages', {
      channelId: args.channelId,
      authorId: args.authorId,
      content: args.content,
    });
    await ctx.scheduler.runAfter(0, internal.chat.generateResponse, {
      channelId: args.channelId,
    });
    return null;
  },
});

export const generateResponse = internalAction({
  args: {
    channelId: v.id('channels'),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    // Instantiate SDK clients inside handlers so module analysis during
    // `convex deploy` does not fail when environment variables are absent.
    const openai = new OpenAI();

    const context = await ctx.runQuery(internal.chat.loadContext, {
      channelId: args.channelId,
    });
    const response = await openai.chat.completions.create({
      model: 'gpt-4o',
      messages: context,
    });
    const content = response.choices[0]?.message.content;
    if (!content) {
      throw new Error('No content in response');
    }
    await ctx.runMutation(internal.chat.writeAgentResponse, {
      channelId: args.channelId,
      content,
    });
    return null;
  },
});

export const loadContext = internalQuery({
  args: {
    channelId: v.id('channels'),
  },
  returns: v.array(
    v.object({
      role: v.union(v.literal('user'), v.literal('assistant')),
      content: v.string(),
    }),
  ),
  handler: async (ctx, args) => {
    const channel = await ctx.db.get('channels', args.channelId);
    if (!channel) {
      throw new Error('Channel not found');
    }
    const recentMessages = await ctx.db
      .query('messages')
      .withIndex('by_channel', (q) => q.eq('channelId', args.channelId))
      .order('desc')
      .take(10);

    // Reverse to chronological (oldest -> newest) order before sending to OpenAI.
    recentMessages.reverse();

    const result: { role: 'user' | 'assistant'; content: string }[] = [];
    for (const message of recentMessages) {
      if (message.authorId) {
        const user = await ctx.db.get('users', message.authorId);
        if (!user) {
          throw new Error('User not found');
        }
        result.push({
          role: 'user' as const,
          content: `${user.name}: ${message.content}`,
        });
      } else {
        result.push({ role: 'assistant' as const, content: message.content });
      }
    }
    return result;
  },
});

export const writeAgentResponse = internalMutation({
  args: {
    channelId: v.id('channels'),
    content: v.string(),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    await ctx.db.insert('messages', {
      channelId: args.channelId,
      content: args.content,
    });
    return null;
  },
});
```

##### convex/schema.ts

```typescript
import { defineSchema, defineTable } from 'convex/server';
import { v } from 'convex/values';

export default defineSchema({
  channels: defineTable({
    name: v.string(),
  }),

  users: defineTable({
    name: v.string(),
  }),

  messages: defineTable({
    channelId: v.id('channels'),
    authorId: v.optional(v.id('users')),
    content: v.string(),
  }).index('by_channel', ['channelId']),
});
```

##### src/App.tsx

```tsx
export default function App() {
  return <div>Hello World</div>;
}
```

## Additional Guidelines

### ID Type Safety Rules

**NEVER cast arbitrary strings to Convex ID types.** Casting bypasses type safety and
causes runtime validation errors when passed to database operations or validators.

#### Forbidden patterns

```typescript
// NEVER do this - dangerous string casting
const badAgentId = 'some-string' as Id<'agents'>;
const badRunId = 'daily-run' as Id<'runs'>;
const fakeId = '12345;agents' as Id<'agents'>; // Synthetic format is still invalid!
```

#### Correct patterns

```typescript
// 1. Obtain real IDs from database inserts (including in tests via `t.run`)
const agentId = await ctx.db.insert('agents', { name: 'planner' });

// In `convex-test`:
const testAgentId = await t.run(async (ctx) => {
  return await ctx.db.insert('agents', { name: 'planner' });
});

// 2. Validate and narrow untrusted external strings with `ctx.db.normalizeId`
const normalizedId = ctx.db.normalizeId('agents', rawIdFromUrl);
if (!normalizedId) {
  throw new Error('Invalid agent ID');
}
const agent = await ctx.db.get('agents', normalizedId);
```

#### Key principles

1. **Convex IDs are opaque database identifiers**—always obtain them from
   `ctx.db.insert(...)` or existing documents, including in tests (`t.run(...)` in
   `convex-test`).
2. **Never fabricate mock IDs**—synthetic strings like `'12345;agents'` are an internal
   test-harness artifact, not valid Convex IDs, and will fail validation outside a
   matching mock.
3. **Validate untrusted string IDs at boundaries**—use
   `ctx.db.normalizeId('tableName', rawId)`, which returns `Id<'tableName'> | null`
   without throwing.

<!-- This document follows common-doc-guidelines.md.
See github.com/jlevy/practical-prose and review guidelines before editing.
-->
