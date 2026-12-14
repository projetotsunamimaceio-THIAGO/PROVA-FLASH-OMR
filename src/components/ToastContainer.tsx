import React from 'react';
import { CheckCircle2, AlertTriangle, Info, XCircle } from 'lucide-react';
import { ToastMessage } from '../types/omr';

interface ToastContainerProps {
  toasts: ToastMessage[];
  onDismiss: (id: string) => void;
}

export const ToastContainer: React.FC<ToastContainerProps> = ({ toasts, onDismiss }) => {
  if (toasts.length === 0) return null;

  return (
    <div className="no-print fixed bottom-5 right-5 z-50 flex flex-col gap-2 max-w-sm pointer-events-none">
      {toasts.map((t) => {
        const styleMap = {
          success: 'border-emerald-500/40 bg-slate-900/95 text-emerald-200',
          error: 'border-rose-500/40 bg-slate-900/95 text-rose-200',
          warning: 'border-amber-500/40 bg-slate-900/95 text-amber-200',
          info: 'border-cyan-500/40 bg-slate-900/95 text-cyan-200',
        };
        const Icon =
          t.type === 'success'
            ? CheckCircle2
            : t.type === 'error'
              ? XCircle
              : t.type === 'warning'
                ? AlertTriangle
                : Info;

        return (
          <div
            key={t.id}
            onClick={() => onDismiss(t.id)}
            className={`pointer-events-auto cursor-pointer flex items-center gap-2.5 px-4 py-3 rounded-xl border shadow-xl text-xs font-semibold tracking-wide transition-all ${styleMap[t.type]}`}
          >
            <Icon className="w-4 h-4 shrink-0" />
            <span>{t.message}</span>
          </div>
        );
      })}
    </div>
  );
};
