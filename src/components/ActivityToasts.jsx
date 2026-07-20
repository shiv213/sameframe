import { Crown, Pause, Play, UserMinus, UserPlus, UserX, X } from "lucide-react";

function ToastIcon({ kind }) {
  if (kind === "joined") return <UserPlus size={16} />;
  if (kind === "left") return <UserMinus size={16} />;
  if (kind === "played") return <Play size={15} fill="currentColor" />;
  if (kind === "paused") return <Pause size={15} fill="currentColor" />;
  if (kind === "host-transferred") return <Crown size={16} />;
  if (kind === "removed" || kind === "error") return <UserX size={16} />;
  return null;
}

export function ActivityToasts({ toasts, onDismiss }) {
  return (
    <div className="toast-stack" aria-live="polite" aria-label="Room activity">
      {toasts.map((toast) => (
        <div className={`activity-toast activity-toast-${toast.kind}`} role="status" key={toast.id}>
          <span className="toast-icon"><ToastIcon kind={toast.kind} /></span>
          <span>{toast.message}</span>
          <button type="button" aria-label="Dismiss notification" onClick={() => onDismiss(toast.id)}><X size={14} /></button>
        </div>
      ))}
    </div>
  );
}
