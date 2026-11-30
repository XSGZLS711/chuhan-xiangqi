'use client';
import { useState } from 'react';
import { Copy, Download } from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from './ui/dialog';
import { useLocale } from '@/lib/use-locale';

/** 导出棋谱: the FEN of the position on the board and a link that opens the whole game, each
 * to copy (or select by hand where the clipboard is refused), and the record as a file. */
export default function RecordExport({
  open,
  onOpenChange,
  fen,
  link,
  onDownload,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  fen: string;
  link: string;
  onDownload: () => void;
}) {
  const { t } = useLocale();
  const [copied, setCopied] = useState<'fen' | 'link' | null>(null);
  async function copy(which: 'fen' | 'link') {
    try {
      await navigator.clipboard.writeText(which === 'fen' ? fen : link);
      setCopied(which);
      setTimeout(() => setCopied(null), 1600);
    } catch {
      /* The field stays there to select by hand. */
    }
  }
  const field = (which: 'fen' | 'link', value: string) => (
    <span className="export-copy">
      <input
        readOnly
        value={value}
        spellCheck={false}
        onFocus={(event) => event.currentTarget.select()}
      />
      <button onClick={() => void copy(which)}>
        <Copy size={15} />
        {t(copied === which ? 'export.copied' : 'export.copy')}
      </button>
    </span>
  );
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="ai-setup record-export">
        <DialogTitle>{t('record.export')}</DialogTitle>
        <DialogDescription>{t('export.dialog.hint')}</DialogDescription>
        <label className="editor-field">
          <span>{t('export.dialog.link')}</span>
          {field('link', link)}
        </label>
        <label className="editor-field">
          <span>{t('export.dialog.fen')}</span>
          {field('fen', fen)}
        </label>
        <button className="primary-button" onClick={onDownload}>
          <Download size={17} />
          {t('export.dialog.download')}
        </button>
      </DialogContent>
    </Dialog>
  );
}
