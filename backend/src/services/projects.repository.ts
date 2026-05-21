import { randomUUID } from 'node:crypto';
import { db } from '../database/db.js';
import type { AttachmentProcessingStatus } from './attachments.repository.js';

export type ProjectRecord = {
  id: string;
  userId: string;
  name: string;
  createdAt: string;
  updatedAt: string;
  chatCount?: number;
  sourceCount?: number;
  sourceInstructions?: string;
};

export type ProjectSourceRecord = {
  id: string;
  projectId: string;
  userId: string;
  originalName: string;
  mimeType: string;
  extension: string;
  sizeBytes: number;
  storageKind: 'db';
  content: Buffer;
  extractedText?: string;
  processingStatus: AttachmentProcessingStatus;
  processingError?: string;
  createdAt: string;
};

export type ProjectSourceSummary = {
  id: string;
  originalName: string;
  mimeType: string;
  extension: string;
  sizeBytes: number;
  status: AttachmentProcessingStatus;
  processingError?: string;
  createdAt: string;
};

type ProjectRow = {
  id: string;
  user_id: string;
  name: string;
  created_at: string | Date;
  updated_at: string | Date;
  chat_count?: string | number;
  source_count?: string | number;
  source_instructions?: string | null;
};

type ProjectSourceRow = {
  id: string;
  project_id: string;
  user_id: string;
  original_name: string;
  mime_type: string;
  extension: string;
  size_bytes: number;
  storage_kind: 'db';
  content: Buffer;
  extracted_text: string | null;
  processing_status: AttachmentProcessingStatus;
  processing_error: string | null;
  created_at: string | Date;
};

function formatDate(value: string | Date) {
  return value instanceof Date ? value.toISOString() : value;
}

function toProjectRecord(row: ProjectRow): ProjectRecord {
  return {
    id: row.id,
    userId: row.user_id,
    name: row.name,
    createdAt: formatDate(row.created_at),
    updatedAt: formatDate(row.updated_at),
    chatCount:
      row.chat_count === undefined ? undefined : Number(row.chat_count),
    sourceCount:
      row.source_count === undefined ? undefined : Number(row.source_count),
    sourceInstructions: row.source_instructions ?? undefined,
  };
}

function toProjectSourceRecord(row: ProjectSourceRow): ProjectSourceRecord {
  return {
    id: row.id,
    projectId: row.project_id,
    userId: row.user_id,
    originalName: row.original_name,
    mimeType: row.mime_type,
    extension: row.extension,
    sizeBytes: row.size_bytes,
    storageKind: row.storage_kind,
    content: row.content,
    extractedText: row.extracted_text ?? undefined,
    processingStatus: row.processing_status,
    processingError: row.processing_error ?? undefined,
    createdAt: formatDate(row.created_at),
  };
}

function toProjectSourceSummary(row: ProjectSourceRow): ProjectSourceSummary {
  return {
    id: row.id,
    originalName: row.original_name,
    mimeType: row.mime_type,
    extension: row.extension,
    sizeBytes: row.size_bytes,
    status: row.processing_status,
    processingError: row.processing_error ?? undefined,
    createdAt: formatDate(row.created_at),
  };
}

export async function projectBelongsToUser(projectId: string, userId: string) {
  const project = await db
    .prepare('SELECT id FROM projects WHERE id = $1 AND user_id = $2')
    .get<{ id: string }>(projectId, userId);

  return Boolean(project);
}

export async function listProjects(userId: string) {
  const rows = await db
    .prepare(
      `SELECT
        projects.id,
        projects.user_id,
        projects.name,
        projects.created_at,
        projects.updated_at,
        COUNT(DISTINCT chats.id) AS chat_count,
        COUNT(DISTINCT project_sources.id) AS source_count
      FROM projects
      LEFT JOIN chats
        ON chats.project_id = projects.id
      LEFT JOIN project_sources
        ON project_sources.project_id = projects.id
      WHERE projects.user_id = $1
      GROUP BY projects.id
      ORDER BY projects.updated_at DESC, projects.created_at DESC`
    )
    .all<ProjectRow>(userId);

  return rows.map(toProjectRecord);
}

export async function createProject(userId: string, name: string) {
  const id = randomUUID();
  const now = new Date().toISOString();

  const row = await db
    .prepare(
      `INSERT INTO projects (id, user_id, name, created_at, updated_at)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING id, user_id, name, created_at, updated_at`
    )
    .get<ProjectRow>(id, userId, name, now, now);

  if (!row) {
    throw new Error('Nao foi possivel criar projeto.');
  }

  return toProjectRecord(row);
}

export async function deleteProject(projectId: string, userId: string) {
  await db
    .prepare(
      `DELETE FROM chats
       WHERE project_id = $1
         AND user_id = $2`
    )
    .run(projectId, userId);

  const row = await db
    .prepare(
      `DELETE FROM projects
       WHERE id = $1
         AND user_id = $2
       RETURNING id`
    )
    .get<{ id: string }>(projectId, userId);

  return Boolean(row);
}

export async function touchProject(projectId: string) {
  await db
    .prepare('UPDATE projects SET updated_at = $1 WHERE id = $2')
    .run(new Date().toISOString(), projectId);
}

export async function createProjectSource(input: {
  projectId: string;
  userId: string;
  originalName: string;
  mimeType: string;
  extension: string;
  sizeBytes: number;
  content: Buffer;
  extractedText?: string;
  processingStatus: AttachmentProcessingStatus;
  processingError?: string;
}) {
  const ownsProject = await projectBelongsToUser(input.projectId, input.userId);
  if (!ownsProject) {
    throw new Error('Projeto nao encontrado.');
  }

  const id = randomUUID();
  const now = new Date().toISOString();
  const row = await db
    .prepare(
      `INSERT INTO project_sources (
        id,
        project_id,
        user_id,
        original_name,
        mime_type,
        extension,
        size_bytes,
        storage_kind,
        content,
        extracted_text,
        processing_status,
        processing_error,
        created_at
      )
      VALUES ($1, $2, $3, $4, $5, $6, $7, 'db', $8, $9, $10, $11, $12)
      RETURNING
        id,
        project_id,
        user_id,
        original_name,
        mime_type,
        extension,
        size_bytes,
        storage_kind,
        content,
        extracted_text,
        processing_status,
        processing_error,
        created_at`
    )
    .get<ProjectSourceRow>(
      id,
      input.projectId,
      input.userId,
      input.originalName,
      input.mimeType,
      input.extension,
      input.sizeBytes,
      input.content,
      input.extractedText ?? null,
      input.processingStatus,
      input.processingError ?? null,
      now
    );

  if (!row) {
    throw new Error('Nao foi possivel salvar fonte do projeto.');
  }

  await touchProject(input.projectId);
  return toProjectSourceRecord(row);
}

export async function listProjectSources(projectId: string, userId: string) {
  const rows = await db
    .prepare(
      `SELECT
        id,
        project_id,
        user_id,
        original_name,
        mime_type,
        extension,
        size_bytes,
        storage_kind,
        content,
        extracted_text,
        processing_status,
        processing_error,
        created_at
      FROM project_sources
      WHERE project_id = $1
        AND user_id = $2
      ORDER BY created_at ASC`
    )
    .all<ProjectSourceRow>(projectId, userId);

  return rows.map(toProjectSourceSummary);
}

export async function getProjectSourceForDownload(
  projectId: string,
  userId: string,
  sourceId: string
) {
  const row = await db
    .prepare(
      `SELECT
        id,
        project_id,
        user_id,
        original_name,
        mime_type,
        extension,
        size_bytes,
        storage_kind,
        content,
        extracted_text,
        processing_status,
        processing_error,
        created_at
      FROM project_sources
      WHERE project_id = $1
        AND user_id = $2
        AND id = $3`
    )
    .get<ProjectSourceRow>(projectId, userId, sourceId);

  return row ? toProjectSourceRecord(row) : undefined;
}

export async function deleteProjectSource(projectId: string, userId: string, sourceId: string) {
  const row = await db
    .prepare(
      `DELETE FROM project_sources
       WHERE project_id = $1
         AND user_id = $2
         AND id = $3
       RETURNING id`
    )
    .get<{ id: string }>(projectId, userId, sourceId);

  if (!row) return false;
  await touchProject(projectId);
  return true;
}

export async function getProjectContextForChat(chatId: string, userId: string) {
  const project = await db
    .prepare(
      `SELECT projects.id, projects.name, projects.source_instructions
       FROM chats
       INNER JOIN projects ON projects.id = chats.project_id
       WHERE chats.id = $1
         AND chats.user_id = $2
         AND projects.user_id = $3`
    )
    .get<{ id: string; name: string; source_instructions: string | null }>(chatId, userId, userId);

  if (!project) {
    return null;
  }

  const rows = await db
    .prepare(
      `SELECT
        id,
        project_id,
        user_id,
        original_name,
        mime_type,
        extension,
        size_bytes,
        storage_kind,
        extracted_text,
        processing_status,
        processing_error,
        created_at
      FROM project_sources
      WHERE project_id = $1
        AND user_id = $2
      ORDER BY created_at ASC`
    )
    .all<Omit<ProjectSourceRow, 'content'> & { content?: Buffer }>(project.id, userId);

  return {
    project: { id: project.id, name: project.name },
    sourceInstructions: project.source_instructions ?? undefined,
    sources: rows.map((row) => toProjectSourceRecord({ ...row, content: row.content ?? Buffer.alloc(0) })),
  };
}

export async function updateProjectInstructions(
  projectId: string,
  userId: string,
  instructions: string
): Promise<boolean> {
  const row = await db
    .prepare(
      `UPDATE projects
       SET source_instructions = $1, updated_at = $2
       WHERE id = $3
         AND user_id = $4
       RETURNING id`
    )
    .get<{ id: string }>(instructions, new Date().toISOString(), projectId, userId);

  return Boolean(row);
}
