import { AlertCircle, Download, FileText } from 'lucide-react';
import {
  downloadAttachment,
  type ChatAttachment,
} from '../../services/chat.service';
import './AttachmentList.css';

interface AttachmentListProps {
  chatId?: string | null;
  attachments: ChatAttachment[];
}

function formatFileSize(bytes: number) {
  const megabytes = bytes / (1024 * 1024);
  if (megabytes >= 1) return `${megabytes.toFixed(megabytes >= 10 ? 0 : 1)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

function getStatusLabel(attachment: ChatAttachment) {
  if (attachment.status === 'ready' || (!attachment.status && !attachment.processingError)) {
    return 'Pronto';
  }
  if (attachment.status === 'unsupported') return 'Nao suportado';
  return attachment.processingError || 'Erro';
}

export function AttachmentList({ chatId, attachments }: AttachmentListProps) {
  if (attachments.length === 0) return null;

  const handleDownload = async (attachment: ChatAttachment) => {
    if (!chatId || attachment.status !== 'ready') return;

    const blob = await downloadAttachment(chatId, attachment.id);
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = attachment.originalName;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  return (
    <div className="message-attachment-list" aria-label="Arquivos anexados">
      {attachments.map((attachment) => {
        const isReady =
          attachment.status === 'ready' || (!attachment.status && !attachment.processingError);
        const isError =
          attachment.status === 'error' ||
          attachment.status === 'unsupported' ||
          Boolean(attachment.processingError);

        return (
          <div
            key={attachment.id}
            className={`message-attachment-item ${isError ? 'error' : ''}`}
            title={attachment.processingError ?? attachment.originalName}
          >
            <div className="message-attachment-icon" aria-hidden="true">
              {isError ? <AlertCircle size={17} /> : <FileText size={17} />}
            </div>
            <div className="message-attachment-meta">
              <div className="message-attachment-name">{attachment.originalName}</div>
              <div className="message-attachment-detail">
                <span>{attachment.extension.replace('.', '').toUpperCase()}</span>
                <span>{formatFileSize(attachment.sizeBytes)}</span>
                <span>{getStatusLabel(attachment)}</span>
              </div>
            </div>
            {isReady && (
              <button
                type="button"
                className="message-attachment-download"
                onClick={() => void handleDownload(attachment)}
                disabled={!chatId}
                title="Baixar arquivo"
                aria-label={`Baixar ${attachment.originalName}`}
              >
                <Download size={16} />
              </button>
            )}
          </div>
        );
      })}
    </div>
  );
}
