import { useLayoutEffect, useRef } from "react";
import { useVault, type Toast } from "../../lib/vault/store";
import { play } from "../../lib/skins/registry";

function ToastView({ toast }: { toast: Toast }) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    void play("toastIn", ref.current);
  }, []);
  const dismiss = () => void play("toastOut", ref.current).then(() => useVault.getState().dismissToast(toast.id));
  return (
    <div className="toast" ref={ref} data-tone={toast.tone} role="status">
      <span>{toast.message}</span>
      {toast.action && (
        <button
          onClick={() => {
            toast.action!.run();
            dismiss();
          }}
        >
          {toast.action.label}
        </button>
      )}
    </div>
  );
}

export function Toasts() {
  const toasts = useVault((s) => s.toasts);
  return (
    <div className="toasts" aria-live="polite">
      {toasts.map((t) => (
        <ToastView key={t.id} toast={t} />
      ))}
    </div>
  );
}
