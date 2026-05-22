import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';
import { useFilePreview } from './useFilePreview';
import type { PendingAttachment } from '../components/chat/ChatInput';

// URL.createObjectURL não existe no jsdom — mock global necessário
const mockObjectUrl = 'blob:mock-url-12345';
beforeEach(() => {
  vi.stubGlobal('URL', {
    createObjectURL: vi.fn(() => mockObjectUrl),
    revokeObjectURL: vi.fn(),
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

function makeAttachment(file: File): PendingAttachment {
  return {
    localId: `${file.name}-${crypto.randomUUID()}`,
    file,
    status: 'selected',
  };
}

function makeCsvFile(rows: string[][], name = 'data.csv'): File {
  const content = rows.map((r) => r.join(',')).join('\n');
  return new File([content], name, { type: 'text/csv' });
}

describe('useFilePreview', () => {
  it('5 attachments simultâneos retornam Map com 5 entradas tipadas corretamente', async () => {
    const attachments = [
      makeAttachment(makeCsvFile([['a'], ['1']], 'f1.csv')),
      makeAttachment(new File([new Uint8Array(10)], 'f2.png', { type: 'image/png' })),
      makeAttachment(new File(['text'], 'f3.txt', { type: 'text/plain' })),
      makeAttachment(makeCsvFile([['x', 'y'], ['1', '2'], ['3', '4']], 'f4.csv')),
      makeAttachment(new File([new Uint8Array(10)], 'f5.jpg', { type: 'image/jpeg' })),
    ];

    const { result } = renderHook(() => useFilePreview(attachments));

    await waitFor(() => expect(result.current.size).toBe(5));

    expect(result.current.get(attachments[0].localId)?.type).toBe('csv');
    expect(result.current.get(attachments[1].localId)?.type).toBe('image');
    expect(result.current.get(attachments[2].localId)?.type).toBe('none');
    expect(result.current.get(attachments[3].localId)?.type).toBe('csv');
    expect(result.current.get(attachments[4].localId)?.type).toBe('image');
  });

  it('revoga objectUrl ao remover attachment de imagem', async () => {
    const file = new File([new Uint8Array(50)], 'foto.jpeg', { type: 'image/jpeg' });
    const attachment = makeAttachment(file);

    const { result, rerender } = renderHook(
      ({ attachments }) => useFilePreview(attachments),
      { initialProps: { attachments: [attachment] } }
    );

    await waitFor(() => {
      const preview = result.current.get(attachment.localId);
      expect(preview?.type).toBe('image');
    });

    // Remove o attachment
    rerender({ attachments: [] });

    await waitFor(() => {
      expect(URL.revokeObjectURL).toHaveBeenCalledWith(mockObjectUrl);
    });
  });

  it('múltiplos attachments mistos retornam Map com entrada por localId', async () => {
    const csvFile = makeCsvFile([['col'], ['val1']]);
    const imgFile = new File([new Uint8Array(50)], 'img.jpg', { type: 'image/jpeg' });
    const txtFile = new File(['texto'], 'notes.txt', { type: 'text/plain' });

    const csvAttachment = makeAttachment(csvFile);
    const imgAttachment = makeAttachment(imgFile);
    const txtAttachment = makeAttachment(txtFile);

    const { result } = renderHook(() =>
      useFilePreview([csvAttachment, imgAttachment, txtAttachment])
    );

    await waitFor(() => expect(result.current.size).toBe(3));

    expect(result.current.get(csvAttachment.localId)?.type).toBe('csv');
    expect(result.current.get(imgAttachment.localId)?.type).toBe('image');
    expect(result.current.get(txtAttachment.localId)?.type).toBe('none');
  });

  it('arquivo .txt retorna none', async () => {
    const file = new File(['hello world'], 'readme.txt', { type: 'text/plain' });
    const attachment = makeAttachment(file);

    const { result } = renderHook(() => useFilePreview([attachment]));

    await waitFor(() => expect(result.current.size).toBe(1));
    expect(result.current.get(attachment.localId)).toEqual({ type: 'none' });
  });

  it('arquivo .png retorna image com objectUrl', async () => {
    const file = new File([new Uint8Array(100)], 'foto.png', { type: 'image/png' });
    const attachment = makeAttachment(file);

    const { result } = renderHook(() => useFilePreview([attachment]));

    await waitFor(() => expect(result.current.size).toBe(1));
    expect(result.current.get(attachment.localId)).toEqual({
      type: 'image',
      objectUrl: mockObjectUrl,
    });
    expect(URL.createObjectURL).toHaveBeenCalledWith(file);
  });

  it('CSV maior que 2MB retorna none sem fazer parse', async () => {
    const bigContent = 'a'.repeat(2 * 1024 * 1024 + 1);
    const file = new File([bigContent], 'huge.csv', { type: 'text/csv' });
    const attachment = makeAttachment(file);

    const { result } = renderHook(() => useFilePreview([attachment]));

    await waitFor(() => expect(result.current.size).toBe(1));
    expect(result.current.get(attachment.localId)).toEqual({ type: 'none' });
  });

  it('CSV vazio retorna none', async () => {
    const file = new File([''], 'empty.csv', { type: 'text/csv' });
    const attachment = makeAttachment(file);

    const { result } = renderHook(() => useFilePreview([attachment]));

    await waitFor(() => expect(result.current.size).toBe(1));
    expect(result.current.get(attachment.localId)).toEqual({ type: 'none' });
  });

  it('CSV com menos de 5 linhas de dados retorna todas as linhas', async () => {
    const file = makeCsvFile([
      ['produto', 'preco'],
      ['Café', '12.90'],
      ['Chá', '8.50'],
    ]);
    const attachment = makeAttachment(file);

    const { result } = renderHook(() => useFilePreview([attachment]));

    await waitFor(() => {
      const preview = result.current.get(attachment.localId);
      expect(preview?.type).toBe('csv');
    });

    const preview = result.current.get(attachment.localId);
    expect(preview).toEqual({
      type: 'csv',
      headers: ['produto', 'preco'],
      rows: [['Café', '12.90'], ['Chá', '8.50']],
    });
  });

  it('retorna headers e até 5 linhas de dados para CSV simples', async () => {
    const csvRows = [
      ['nome', 'idade', 'cidade'],
      ['Ana', '28', 'SP'],
      ['Bruno', '35', 'RJ'],
      ['Carla', '22', 'BH'],
      ['Diego', '41', 'RS'],
      ['Eva', '30', 'PR'],
      ['Fábio', '27', 'PE'],
    ];
    const file = makeCsvFile(csvRows);
    const attachment = makeAttachment(file);

    const { result } = renderHook(() => useFilePreview([attachment]));

    await waitFor(() => {
      const preview = result.current.get(attachment.localId);
      expect(preview?.type).toBe('csv');
    });

    const preview = result.current.get(attachment.localId);
    expect(preview).toEqual({
      type: 'csv',
      headers: ['nome', 'idade', 'cidade'],
      rows: [
        ['Ana', '28', 'SP'],
        ['Bruno', '35', 'RJ'],
        ['Carla', '22', 'BH'],
        ['Diego', '41', 'RS'],
        ['Eva', '30', 'PR'],
      ],
    });
  });
});
