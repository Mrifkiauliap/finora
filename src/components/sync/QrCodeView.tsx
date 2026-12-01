'use client';

import * as React from 'react';
import { Maximize2 } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Dialog, DialogContent } from '@/components/ui/Dialog';
import { buildQrSvgPath, generateQrMatrix } from '@/lib/qrSvg';
import { cn } from '@/lib/cn';

export function QrCodeView({
  value,
  label = 'Kode QR Sinkronisasi Finora',
  className,
}: {
  value: string;
  label?: string;
  className?: string;
}) {
  const [zoomOpen, setZoomOpen] = React.useState(false);

  const rendered = React.useMemo(() => {
    try {
      const matrix = generateQrMatrix(value);
      const { viewBoxSize, pathData } = buildQrSvgPath(matrix, 4);
      return { ok: true as const, viewBoxSize, pathData, version: matrix.version };
    } catch (error) {
      return {
        ok: false as const,
        message:
          error instanceof Error
            ? error.message
            : 'Kode terlalu panjang untuk ditampilkan sebagai QR Code.',
      };
    }
  }, [value]);

  if (!rendered.ok) {
    return (
      <div
        className={cn(
          'rounded-2xl border border-amber-500/40 bg-amber-500/10 p-4 text-xs text-[var(--status-warning)]',
          className
        )}
      >
        {rendered.message}
      </div>
    );
  }

  return (
    <>
      <div
        className={cn(
          'inline-flex flex-col items-center gap-2.5 p-3.5 sm:p-4 rounded-2xl bg-white border border-[var(--border-subtle)] shadow-sm max-w-full',
          className
        )}
      >
        <svg
          role="img"
          aria-label={label}
          viewBox={`0 0 ${rendered.viewBoxSize} ${rendered.viewBoxSize}`}
          shapeRendering="crispEdges"
          className="w-60 h-60 sm:w-68 sm:h-68 max-w-full block"
        >
          <rect width={rendered.viewBoxSize} height={rendered.viewBoxSize} fill="#FFFFFF" />
          <path d={rendered.pathData} fill="#000000" />
        </svg>
        <div className="w-full flex items-center justify-between gap-2 pt-0.5">
          <span className="text-[11px] font-medium text-slate-600">
            QR v{rendered.version}
          </span>
          <Button
            type="button"
            size="sm"
            variant="ghost"
            onClick={() => setZoomOpen(true)}
            className="h-7 px-2 text-[11px] font-semibold text-emerald-700 hover:text-emerald-800 hover:bg-emerald-50"
          >
            <Maximize2 className="w-3 h-3" />
            Perbesar QR
          </Button>
        </div>
      </div>

      <Dialog open={zoomOpen} onOpenChange={setZoomOpen}>
        <DialogContent
          title={label}
          description="Tampilan layar penuh kontras tinggi agar mudah dipindai kamera perangkat lain."
        >
          <div className="flex flex-col items-center gap-4">
            <div className="w-full max-w-[340px] aspect-square p-4 rounded-2xl bg-white border border-slate-200 flex items-center justify-center">
              <svg
                role="img"
                aria-label={`${label} (diperbesar)`}
                viewBox={`0 0 ${rendered.viewBoxSize} ${rendered.viewBoxSize}`}
                shapeRendering="crispEdges"
                className="w-full h-full block"
              >
                <rect width={rendered.viewBoxSize} height={rendered.viewBoxSize} fill="#FFFFFF" />
                <path d={rendered.pathData} fill="#000000" />
              </svg>
            </div>
            <Button
              type="button"
              variant="outline"
              className="w-full sm:w-auto"
              onClick={() => setZoomOpen(false)}
            >
              Tutup
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
