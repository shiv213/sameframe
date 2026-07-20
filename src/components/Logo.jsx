export function Logo({ compact = false }) {
  return (
    <div className="logo" aria-label="SameFrame">
      <svg className="logo-mark" viewBox="0 0 32 32" aria-hidden="true">
        <path d="M4 13V4h9M19 4h9v9M28 19v9h-9M13 28H4v-9" />
      </svg>
      {!compact && <span>SameFrame</span>}
    </div>
  );
}
