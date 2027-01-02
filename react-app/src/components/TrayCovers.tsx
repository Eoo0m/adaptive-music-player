import type { Track } from '../types';

export function TrayCovers({ tracks, onRemove, slots = 0 }: {
  tracks: Track[];
  onRemove: (track: Track) => void;
  slots?: number;
}) {
  return (
    <div className="ct-left">
      <div className="ct-covers" id="ctCovers">
        {tracks.map(t => (
          <div key={t.track_key} className="ct-cover-item">
            {t.cover_image_url
              ? <img src={t.cover_image_url} alt="" />
              : <div className="ct-cover-placeholder" />
            }
            <button
              className="ct-remove"
              aria-label={`${t.title || t.track || t.track_name || '곡'} 빼기`}
              onClick={e => { e.stopPropagation(); onRemove(t); }}
            >✕</button>
          </div>
        ))}
        {Array.from({ length: Math.max(0, slots - tracks.length) }, (_, i) =>
          <div className="ct-add-more-btn" key={i} aria-hidden="true" />)}
      </div>
    </div>
  );
}
