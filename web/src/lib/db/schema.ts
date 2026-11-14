import {
  pgTable,
  text,
  timestamp,
  integer,
  real,
  jsonb,
  boolean,
  index,
  uniqueIndex,
  customType,
  primaryKey,
} from "drizzle-orm/pg-core";

/** pgvector column (768 dims by default; provider-specific sizes stored in meta). */
export const vector = customType<{ data: number[]; driverData: string }>({
  dataType() {
    return "vector(768)";
  },
  toDriver(value: number[]) {
    return `[${value.join(",")}]`;
  },
  fromDriver(value: string) {
    return value
      .replace(/^\[|\]$/g, "")
      .split(",")
      .filter(Boolean)
      .map(Number);
  },
});

const id = () => text("id").primaryKey();
const createdAt = () => timestamp("created_at", { withTimezone: true }).notNull().defaultNow();
const updatedAt = () => timestamp("updated_at", { withTimezone: true }).notNull().defaultNow();

export const users = pgTable("user", {
  id: id(),
  email: text("email").notNull().unique(),
  passwordHash: text("password_hash").notNull(),
  displayName: text("display_name").notNull(),
  createdAt: createdAt(),
});

export const sessions = pgTable(
  "session",
  {
    id: id(),
    userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    createdAt: createdAt(),
  },
  (t) => [index("session_user_idx").on(t.userId)],
);

export const workspaces = pgTable("workspace", {
  id: id(),
  ownerId: text("owner_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  createdAt: createdAt(),
});

export type SourceKind = "url" | "upload" | "text" | "manual" | "api";

export const sources = pgTable(
  "source",
  {
    id: id(),
    workspaceId: text("workspace_id").notNull().references(() => workspaces.id, { onDelete: "cascade" }),
    kind: text("kind").$type<SourceKind>().notNull(),
    url: text("url"),
    provider: text("provider"),
    title: text("title"),
    oembed: jsonb("oembed").$type<Record<string, unknown>>(),
    opengraph: jsonb("opengraph").$type<Record<string, unknown>>(),
    raw: jsonb("raw").$type<Record<string, unknown>>(),
    fileKey: text("file_key"),
    mime: text("mime"),
    width: integer("width"),
    height: integer("height"),
    sha256: text("sha256"),
    createdAt: createdAt(),
  },
  (t) => [index("source_ws_idx").on(t.workspaceId)],
);

export const ENTITY_KINDS = [
  "image",
  "text",
  "url",
  "film",
  "music",
  "album",
  "artist",
  "person",
  "place",
  "object",
  "brand",
  "artwork",
  "video",
  "experience",
  "note",
  "food",
] as const;
export type EntityKind = (typeof ENTITY_KINDS)[number];

export type Privacy = "private" | "excluded_from_ai";

export const entities = pgTable(
  "cultural_entity",
  {
    id: id(),
    workspaceId: text("workspace_id").notNull().references(() => workspaces.id, { onDelete: "cascade" }),
    kind: text("kind").$type<EntityKind>().notNull(),
    title: text("title").notNull(),
    subtitle: text("subtitle"),
    description: text("description"),
    year: integer("year"),
    externalIds: jsonb("external_ids").$type<Record<string, string>>().notNull().default({}),
    attributes: jsonb("attributes").$type<Record<string, unknown>>().notNull().default({}),
    tags: jsonb("tags").$type<string[]>().notNull().default([]),
    primarySourceId: text("primary_source_id").references(() => sources.id, { onDelete: "set null" }),
    coverFileKey: text("cover_file_key"),
    coverUrl: text("cover_url"),
    embedding: vector("embedding"),
    embeddingModel: text("embedding_model"),
    privacy: text("privacy").$type<Privacy>().notNull().default("private"),
    deletedAt: timestamp("deleted_at", { withTimezone: true }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index("entity_ws_idx").on(t.workspaceId), index("entity_kind_idx").on(t.workspaceId, t.kind)],
);

export const collections = pgTable("collection", {
  id: id(),
  workspaceId: text("workspace_id").notNull().references(() => workspaces.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  description: text("description"),
  createdAt: createdAt(),
});

export const collectionItems = pgTable(
  "collection_item",
  {
    collectionId: text("collection_id").notNull().references(() => collections.id, { onDelete: "cascade" }),
    entityId: text("entity_id").notNull().references(() => entities.id, { onDelete: "cascade" }),
    position: integer("position").notNull().default(0),
    createdAt: createdAt(),
  },
  (t) => [primaryKey({ columns: [t.collectionId, t.entityId] })],
);

export type ViewMode = "archive" | "canvas" | "research" | "graph" | "dashboard";

export const canvasDocuments = pgTable(
  "canvas_document",
  {
    id: id(),
    workspaceId: text("workspace_id").notNull().references(() => workspaces.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    camera: jsonb("camera").$type<{ x: number; y: number; z: number }>().notNull().default({ x: 0, y: 0, z: 1 }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index("canvas_ws_idx").on(t.workspaceId)],
);

export type CanvasObjectKind = "entity" | "note" | "group" | "section" | "connector";

export const canvasObjects = pgTable(
  "canvas_object",
  {
    id: id(),
    canvasId: text("canvas_id").notNull().references(() => canvasDocuments.id, { onDelete: "cascade" }),
    entityId: text("entity_id").references(() => entities.id, { onDelete: "cascade" }),
    kind: text("kind").$type<CanvasObjectKind>().notNull(),
    x: real("x").notNull().default(0),
    y: real("y").notNull().default(0),
    w: real("w").notNull().default(240),
    h: real("h").notNull().default(240),
    rotation: real("rotation").notNull().default(0),
    zIndex: integer("z_index").notNull().default(0),
    parentId: text("parent_id"),
    props: jsonb("props").$type<Record<string, unknown>>().notNull().default({}),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index("canvas_object_canvas_idx").on(t.canvasId)],
);

export type RelationLayer = "world" | "personal" | "interpretation";
export type RelationSourceKind = "user" | "provider" | "ai" | "rules";

export const relations = pgTable(
  "entity_relation",
  {
    id: id(),
    workspaceId: text("workspace_id").notNull().references(() => workspaces.id, { onDelete: "cascade" }),
    fromEntityId: text("from_entity_id").notNull().references(() => entities.id, { onDelete: "cascade" }),
    toEntityId: text("to_entity_id").notNull().references(() => entities.id, { onDelete: "cascade" }),
    predicate: text("predicate").notNull(),
    layer: text("layer").$type<RelationLayer>().notNull(),
    sourceKind: text("source_kind").$type<RelationSourceKind>().notNull(),
    provider: text("provider"),
    confidence: real("confidence").notNull().default(1),
    evidence: jsonb("evidence").$type<Record<string, unknown>>().notNull().default({}),
    status: text("status").$type<"proposed" | "accepted" | "rejected">().notNull().default("accepted"),
    createdAt: createdAt(),
  },
  (t) => [
    index("relation_from_idx").on(t.fromEntityId),
    index("relation_to_idx").on(t.toEntityId),
    uniqueIndex("relation_unique").on(t.fromEntityId, t.toEntityId, t.predicate, t.layer),
  ],
);

export type SignalKind = "saved" | "viewed" | "liked" | "disliked" | "revisited" | "experienced" | "placed";

export const tasteSignals = pgTable(
  "taste_signal",
  {
    id: id(),
    workspaceId: text("workspace_id").notNull().references(() => workspaces.id, { onDelete: "cascade" }),
    entityId: text("entity_id").references(() => entities.id, { onDelete: "cascade" }),
    kind: text("kind").$type<SignalKind>().notNull(),
    weight: real("weight").notNull().default(1),
    createdAt: createdAt(),
  },
  (t) => [index("signal_ws_idx").on(t.workspaceId)],
);

export type HypothesisStatus = "proposed" | "agreed" | "partially_agreed" | "rejected" | "other_reason";

export interface HypothesisEvidence {
  entityIds: string[];
  note: string;
}

export const hypotheses = pgTable(
  "taste_hypothesis",
  {
    id: id(),
    workspaceId: text("workspace_id").notNull().references(() => workspaces.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    statement: text("statement").notNull(),
    evidence: jsonb("evidence").$type<HypothesisEvidence[]>().notNull().default([]),
    counterexamples: jsonb("counterexamples").$type<HypothesisEvidence[]>().notNull().default([]),
    confidence: real("confidence").notNull().default(0.5),
    provider: text("provider").notNull(),
    model: text("model"),
    status: text("status").$type<HypothesisStatus>().notNull().default("proposed"),
    userNote: text("user_note"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index("hypothesis_ws_idx").on(t.workspaceId)],
);

export const experiences = pgTable("experience", {
  id: id(),
  workspaceId: text("workspace_id").notNull().references(() => workspaces.id, { onDelete: "cascade" }),
  entityId: text("entity_id").references(() => entities.id, { onDelete: "set null" }),
  note: text("note").notNull(),
  reaction: text("reaction").$type<"loved" | "liked" | "neutral" | "disliked">(),
  happenedAt: timestamp("happened_at", { withTimezone: true }).notNull().defaultNow(),
  createdAt: createdAt(),
});

export type DiscoverMode = "adjacent" | "cross_domain" | "serendipity";

export const recommendations = pgTable(
  "recommendation",
  {
    id: id(),
    workspaceId: text("workspace_id").notNull().references(() => workspaces.id, { onDelete: "cascade" }),
    mode: text("mode").$type<DiscoverMode>().notNull(),
    candidate: jsonb("candidate").$type<Record<string, unknown>>().notNull(),
    reason: text("reason").notNull(),
    evidence: jsonb("evidence").$type<Record<string, unknown>>().notNull().default({}),
    provider: text("provider").notNull(),
    status: text("status").$type<"new" | "saved" | "dismissed" | "tried">().notNull().default("new"),
    createdAt: createdAt(),
  },
  (t) => [index("reco_ws_idx").on(t.workspaceId)],
);

export const generatedArtifacts = pgTable("generated_artifact", {
  id: id(),
  workspaceId: text("workspace_id").notNull().references(() => workspaces.id, { onDelete: "cascade" }),
  kind: text("kind").$type<"portrait" | "film" | "board">().notNull(),
  fileKey: text("file_key"),
  params: jsonb("params").$type<Record<string, unknown>>().notNull().default({}),
  isGenerated: boolean("is_generated").notNull().default(true),
  createdAt: createdAt(),
});

/** Import jobs (Engine A): one user-export file → parsed candidates → entities, resumable and idempotent. */
export type ImportStatus = "queued" | "running" | "done" | "failed";
export const importJobs = pgTable(
  "import_job",
  {
    id: id(),
    workspaceId: text("workspace_id").notNull().references(() => workspaces.id, { onDelete: "cascade" }),
    source: text("source").notNull(),
    fileName: text("file_name").notNull(),
    sha256: text("sha256").notNull(),
    status: text("status").$type<ImportStatus>().notNull().default("queued"),
    total: integer("total").notNull().default(0),
    processed: integer("processed").notNull().default(0),
    created: integer("created").notNull().default(0),
    duplicates: integer("duplicates").notNull().default(0),
    failed: integer("failed").notNull().default(0),
    skipped: integer("skipped").notNull().default(0),
    /** Parsed candidates (bounded) so the job can resume after a cold start. */
    items: jsonb("items").$type<unknown[]>().notNull().default([]),
    notes: jsonb("notes").$type<string[]>().notNull().default([]),
    errors: jsonb("errors").$type<string[]>().notNull().default([]),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
    finishedAt: timestamp("finished_at", { withTimezone: true }),
  },
  (t) => [index("import_job_ws_idx").on(t.workspaceId)],
);

/** Connected external accounts (Track B, official API integrations). Tokens are encrypted at rest (AES-256-GCM). */
export type ConnectedAccountStatus = "connected" | "expired" | "revoked" | "error";
export const connectedAccounts = pgTable(
  "connected_account",
  {
    id: id(),
    workspaceId: text("workspace_id").notNull().references(() => workspaces.id, { onDelete: "cascade" }),
    provider: text("provider").notNull(),
    externalUserId: text("external_user_id"),
    displayName: text("display_name"),
    scopes: jsonb("scopes").$type<string[]>().notNull().default([]),
    accessTokenEnc: text("access_token_enc"),
    refreshTokenEnc: text("refresh_token_enc"),
    expiresAt: timestamp("expires_at", { withTimezone: true }),
    status: text("status").$type<ConnectedAccountStatus>().notNull().default("connected"),
    lastSyncAt: timestamp("last_sync_at", { withTimezone: true }),
    lastError: text("last_error"),
    /** Provider-specific state: sync cursor / snapshot ids, last sync counts, picker sessions. Never tokens. */
    meta: jsonb("meta").$type<Record<string, unknown>>().notNull().default({}),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [uniqueIndex("connected_account_ws_provider").on(t.workspaceId, t.provider)],
);

/** Bearer tokens for the ABITUS Context Gateway (remote MCP). Only the sha256 hash is stored. */
export const aiAccessTokens = pgTable(
  "ai_access_token",
  {
    id: id(),
    workspaceId: text("workspace_id").notNull().references(() => workspaces.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    tokenHash: text("token_hash").notNull().unique(),
    scopes: jsonb("scopes").$type<string[]>().notNull().default(["read"]),
    lastUsedAt: timestamp("last_used_at", { withTimezone: true }),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [index("ai_access_token_ws_idx").on(t.workspaceId)],
);

/** Audit log: one row per MCP tool call made with an AI access token. */
export const aiAccessLogs = pgTable(
  "ai_access_log",
  {
    id: id(),
    workspaceId: text("workspace_id").notNull().references(() => workspaces.id, { onDelete: "cascade" }),
    tokenId: text("token_id").references(() => aiAccessTokens.id, { onDelete: "set null" }),
    tool: text("tool").notNull(),
    argsSummary: text("args_summary"),
    resultCount: integer("result_count").notNull().default(0),
    createdAt: createdAt(),
  },
  (t) => [index("ai_access_log_ws_idx").on(t.workspaceId, t.createdAt)],
);

/** ABITUS ID: a public page at /@handle. Private until the person turns it on; shows only items they put on it. */
export const profiles = pgTable("profile", {
  workspaceId: text("workspace_id").primaryKey().references(() => workspaces.id, { onDelete: "cascade" }),
  handle: text("handle").notNull().unique(),
  bio: text("bio"),
  isPublic: boolean("is_public").notNull().default(false),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

export const profileItems = pgTable(
  "profile_item",
  {
    workspaceId: text("workspace_id").notNull().references(() => workspaces.id, { onDelete: "cascade" }),
    entityId: text("entity_id").notNull().references(() => entities.id, { onDelete: "cascade" }),
    createdAt: createdAt(),
  },
  (t) => [primaryKey({ columns: [t.workspaceId, t.entityId] })],
);

export type User = typeof users.$inferSelect;
export type Workspace = typeof workspaces.$inferSelect;
export type Source = typeof sources.$inferSelect;
export type Entity = typeof entities.$inferSelect;
export type NewEntity = typeof entities.$inferInsert;
export type CanvasDocument = typeof canvasDocuments.$inferSelect;
export type CanvasObject = typeof canvasObjects.$inferSelect;
export type Relation = typeof relations.$inferSelect;
export type Hypothesis = typeof hypotheses.$inferSelect;
export type Recommendation = typeof recommendations.$inferSelect;
export type Experience = typeof experiences.$inferSelect;
export type ImportJob = typeof importJobs.$inferSelect;
export type ConnectedAccount = typeof connectedAccounts.$inferSelect;
export type AiAccessToken = typeof aiAccessTokens.$inferSelect;
export type AiAccessLog = typeof aiAccessLogs.$inferSelect;
