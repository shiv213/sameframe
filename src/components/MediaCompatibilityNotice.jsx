import { Check, Copy, VolumeX } from "lucide-react";
import { useState } from "react";

export function MediaCompatibilityNotice({ compatibility }) {
  const [copied, setCopied] = useState(false);
  if (!compatibility) return null;
  function copyCommand() {
    navigator.clipboard.writeText(compatibility.command).then(() => {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1400);
    });
  }
  return (
    <div className="media-compatibility-notice" role="alert">
      <VolumeX size={18} />
      <div>
        <strong>Browser audio isn’t available</strong>
        <p>{compatibility.message}</p>
        {compatibility.command && (
          <div className="compatibility-command">
            <code>{compatibility.command}</code>
            <button type="button" onClick={copyCommand}>
              {copied ? <Check size={13} /> : <Copy size={13} />} {copied ? "Copied" : "Copy fix command"}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
