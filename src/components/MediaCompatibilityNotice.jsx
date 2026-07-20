import { VolumeX } from "lucide-react";

export function MediaCompatibilityNotice({ compatibility }) {
  if (!compatibility) return null;
  return (
    <div className="media-compatibility-notice" role="alert">
      <VolumeX size={18} />
      <div>
        <strong>Browser audio isn’t available</strong>
        <p>{compatibility.message}</p>
      </div>
    </div>
  );
}
