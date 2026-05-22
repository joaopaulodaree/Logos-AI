import test from 'node:test';
import assert from 'node:assert/strict';

import { db } from '../src/database/db.js';
import {
  getProjectContextForChat,
  updateProjectInstructions,
} from '../src/services/projects.repository.js';

const originalPrepare = db.prepare;

type StubOptions = {
  project?: { id: string; name: string; source_instructions: string | null } | undefined;
  sources?: Array<{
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
    processing_status: string;
    processing_error: string | null;
    created_at: string;
  }>;
  updatedRow?: { id: string } | undefined;
};

function installStub(opts: StubOptions) {
  db.prepare = ((sql: string) => ({
    async get(..._params: unknown[]) {
      if (sql.includes('FROM chats') && sql.includes('projects')) {
        return opts.project ?? undefined;
      }
      if (sql.includes('UPDATE projects') && sql.includes('source_instructions')) {
        return opts.updatedRow ?? undefined;
      }
      return undefined;
    },
    async all(..._params: unknown[]) {
      if (sql.includes('FROM project_sources')) {
        return opts.sources ?? [];
      }
      return [];
    },
    async run(..._params: unknown[]) {},
  })) as typeof db.prepare;
}

function restoreStub() {
  db.prepare = originalPrepare;
}

// ─── getProjectContextForChat ────────────────────────────────────────────────

test('getProjectContextForChat retorna null quando o projeto não existe', async () => {
  installStub({ project: undefined });
  try {
    const result = await getProjectContextForChat('chat-1', 'user-1');
    assert.strictEqual(result, null);
  } finally {
    restoreStub();
  }
});

test('getProjectContextForChat inclui sourceInstructions quando preenchido', async () => {
  installStub({
    project: { id: 'proj-1', name: 'Meu Projeto', source_instructions: 'Cite a página.' },
    sources: [],
  });
  try {
    const result = await getProjectContextForChat('chat-1', 'user-1');
    assert.ok(result, 'resultado não pode ser null');
    assert.strictEqual(result.sourceInstructions, 'Cite a página.');
  } finally {
    restoreStub();
  }
});

test('getProjectContextForChat retorna sourceInstructions undefined quando null no banco', async () => {
  installStub({
    project: { id: 'proj-1', name: 'Meu Projeto', source_instructions: null },
    sources: [],
  });
  try {
    const result = await getProjectContextForChat('chat-1', 'user-1');
    assert.ok(result, 'resultado não pode ser null');
    assert.strictEqual(result.sourceInstructions, undefined);
  } finally {
    restoreStub();
  }
});

test('getProjectContextForChat retorna lista de fontes do projeto', async () => {
  installStub({
    project: { id: 'proj-1', name: 'Meu Projeto', source_instructions: null },
    sources: [
      {
        id: 'src-1',
        project_id: 'proj-1',
        user_id: 'user-1',
        original_name: 'dados.csv',
        mime_type: 'text/csv',
        extension: 'csv',
        size_bytes: 1024,
        storage_kind: 'db',
        content: Buffer.from('col1,col2'),
        extracted_text: 'col1,col2\n1,2',
        processing_status: 'ready',
        processing_error: null,
        created_at: '2026-01-01T00:00:00Z',
      },
    ],
  });
  try {
    const result = await getProjectContextForChat('chat-1', 'user-1');
    assert.ok(result);
    assert.strictEqual(result.sources.length, 1);
    assert.strictEqual(result.sources[0].originalName, 'dados.csv');
    assert.strictEqual(result.sources[0].extractedText, 'col1,col2\n1,2');
  } finally {
    restoreStub();
  }
});

// ─── updateProjectInstructions ───────────────────────────────────────────────

test('updateProjectInstructions retorna true quando o projeto existe', async () => {
  installStub({ updatedRow: { id: 'proj-1' } });
  try {
    const result = await updateProjectInstructions('proj-1', 'user-1', 'Nova instrução');
    assert.strictEqual(result, true);
  } finally {
    restoreStub();
  }
});

test('updateProjectInstructions retorna false quando o projeto não existe', async () => {
  installStub({ updatedRow: undefined });
  try {
    const result = await updateProjectInstructions('proj-nao-existe', 'user-1', 'texto');
    assert.strictEqual(result, false);
  } finally {
    restoreStub();
  }
});
