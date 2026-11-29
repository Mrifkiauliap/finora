'use client';

import * as React from 'react';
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
    <div
      className={cn(
        'inline-flex flex-col items-center gap-2 p-3 rounded-2xl bg-white border border-[var(--border-subtle)] shadow-sm',
        className
      )}
    >
      <svg
        role="img"
        aria-label={label}
        viewBox={`0 0 ${rendered.viewBoxSize} ${rendered.viewBoxSize}`}
        shapeRendering="crispEdges"
        className="w-56 h-56 sm:w-64 sm:h-64 block"
      >
        <rect width={rendered.viewBoxSize} height={rendered.viewBoxSize} fill="#FFFFFF" />
        <path d={rendered.pathData} fill="#0B1220" />
      </svg>
      <span className="text-[11px] font-medium text-slate-500">
        QR v{rendered.version} • Pindai dari Finora perangkat lain
      </span>
    </div>
  );
}
