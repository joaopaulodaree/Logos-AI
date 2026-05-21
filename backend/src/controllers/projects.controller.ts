import { FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { processUploadBuffer } from '../services/file-processing.service.js';
import {
  createProject,
  createProjectSource,
  deleteProject,
  deleteProjectSource,
  getProjectSourceForDownload,
  listProjects,
  listProjectSources,
  projectBelongsToUser,
  updateProjectInstructions,
} from '../services/projects.repository.js';
import {
  MAX_ATTACHMENTS_PER_MESSAGE,
  validateUploadFile,
} from '../utils/file-validation.js';

type JWTUser = { id: string; name: string; email: string };

function sanitizeDownloadFilename(filename: string) {
  return filename.replace(/[\r\n"]/g, '_');
}

async function verifyAuth(request: FastifyRequest, reply: FastifyReply): Promise<JWTUser | null> {
  try {
    await request.jwtVerify();
    return request.user as JWTUser;
  } catch {
    reply.status(401).send({ error: 'Nao autorizado. Faca login novamente.' });
    return null;
  }
}

export async function getProjects(request: FastifyRequest, reply: FastifyReply) {
  const user = await verifyAuth(request, reply);
  if (!user) return;

  const projects = await listProjects(user.id);
  return reply.send({ projects });
}

export async function postProject(request: FastifyRequest, reply: FastifyReply) {
  const user = await verifyAuth(request, reply);
  if (!user) return;

  const parsed = z
    .object({
      name: z.string().trim().min(1).max(120),
    })
    .safeParse(request.body);

  if (!parsed.success) {
    return reply.status(400).send({ error: parsed.error.issues[0].message });
  }

  const project = await createProject(user.id, parsed.data.name);
  return reply.status(201).send({ project });
}

export async function removeProject(request: FastifyRequest, reply: FastifyReply) {
  const user = await verifyAuth(request, reply);
  if (!user) return;

  const { projectId } = request.params as { projectId: string };
  const deleted = await deleteProject(projectId, user.id);

  if (!deleted) {
    return reply.status(404).send({ error: 'Projeto nao encontrado.' });
  }

  return reply.send({ success: true });
}

export async function getProjectSources(request: FastifyRequest, reply: FastifyReply) {
  const user = await verifyAuth(request, reply);
  if (!user) return;

  const { projectId } = request.params as { projectId: string };
  const ownsProject = await projectBelongsToUser(projectId, user.id);

  if (!ownsProject) {
    return reply.status(404).send({ error: 'Projeto nao encontrado.' });
  }

  const sources = await listProjectSources(projectId, user.id);
  return reply.send({ sources });
}

export async function uploadProjectSources(request: FastifyRequest, reply: FastifyReply) {
  const user = await verifyAuth(request, reply);
  if (!user) return;

  const { projectId } = request.params as { projectId: string };
  const ownsProject = await projectBelongsToUser(projectId, user.id);

  if (!ownsProject) {
    return reply.status(404).send({ error: 'Projeto nao encontrado.' });
  }

  if (!request.isMultipart()) {
    return reply.status(400).send({ error: 'Envie os arquivos como multipart/form-data.' });
  }

  const sources = [];
  const failed: Array<{ originalName: string; reason: string }> = [];
  let fileCount = 0;

  try {
    for await (const file of request.files()) {
      fileCount += 1;

      if (fileCount > MAX_ATTACHMENTS_PER_MESSAGE) {
        failed.push({
          originalName: file.filename || `arquivo-${fileCount}`,
          reason: `Limite de ${MAX_ATTACHMENTS_PER_MESSAGE} arquivos por upload excedido.`,
        });
        file.file.resume();
        continue;
      }

      let content: Buffer;
      try {
        content = await file.toBuffer();
      } catch (error) {
        failed.push({
          originalName: file.filename || `arquivo-${fileCount}`,
          reason:
            error instanceof Error
              ? `Falha ao ler arquivo: ${error.message.slice(0, 200)}`
              : 'Falha ao ler arquivo.',
        });
        continue;
      }

      const validation = validateUploadFile({
        filename: file.filename,
        mimeType: file.mimetype,
        sizeBytes: content.byteLength,
      });

      if (!validation.ok) {
        failed.push({
          originalName: file.filename || `arquivo-${fileCount}`,
          reason: validation.reason,
        });
        continue;
      }

      const processed = await processUploadBuffer({
        originalName: file.filename,
        extension: validation.extension,
        mimeType: validation.mimeType,
        content,
      });

      const source = await createProjectSource({
        projectId,
        userId: user.id,
        originalName: file.filename,
        mimeType: validation.mimeType,
        extension: validation.extension,
        sizeBytes: content.byteLength,
        content,
        extractedText: processed.extractedText,
        processingStatus: processed.processingStatus,
        processingError: processed.processingError,
      });

      sources.push({
        id: source.id,
        originalName: source.originalName,
        mimeType: source.mimeType,
        extension: source.extension,
        sizeBytes: source.sizeBytes,
        status: source.processingStatus,
        processingError: source.processingError,
        createdAt: source.createdAt,
      });
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Upload falhou.';
    return reply.status(400).send({ error: message });
  }

  return reply.status(201).send({ sources, failed });
}

export async function downloadProjectSource(request: FastifyRequest, reply: FastifyReply) {
  const user = await verifyAuth(request, reply);
  if (!user) return;

  const { projectId, sourceId } = request.params as { projectId: string; sourceId: string };
  const source = await getProjectSourceForDownload(projectId, user.id, sourceId);

  if (!source) {
    return reply.status(404).send({ error: 'Fonte nao encontrada.' });
  }

  return reply
    .header('Content-Type', source.mimeType)
    .header(
      'Content-Disposition',
      `attachment; filename="${sanitizeDownloadFilename(source.originalName)}"`
    )
    .send(source.content);
}

export async function removeProjectSource(request: FastifyRequest, reply: FastifyReply) {
  const user = await verifyAuth(request, reply);
  if (!user) return;

  const { projectId, sourceId } = request.params as { projectId: string; sourceId: string };
  const deleted = await deleteProjectSource(projectId, user.id, sourceId);

  if (!deleted) {
    return reply.status(404).send({ error: 'Fonte nao encontrada.' });
  }

  return reply.send({ success: true });
}

export async function patchProjectInstructions(request: FastifyRequest, reply: FastifyReply) {
  const user = await verifyAuth(request, reply);
  if (!user) return;

  const { projectId } = request.params as { projectId: string };

  const parsed = z
    .object({ instructions: z.string().max(4000) })
    .safeParse(request.body);

  if (!parsed.success) {
    return reply.status(400).send({ error: parsed.error.issues[0].message });
  }

  const updated = await updateProjectInstructions(projectId, user.id, parsed.data.instructions);

  if (!updated) {
    return reply.status(404).send({ error: 'Projeto não encontrado.' });
  }

  return reply.send({ success: true });
}
