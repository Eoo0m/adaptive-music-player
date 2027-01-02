import { useFavorites } from '../hooks/useFavorites';
import { useMusicKit } from '../hooks/useMusicKit';
import { logAction } from '../api';

export function TrackCard({ track, onClick }) {
    const { isFavorite, toggle } = useFavorites();
    const { play } = useMusicKit();
    const isFav = isFavorite(track.track_key);
    const title = track.title || track.track || track.track_name || 'Unknown';
    const artist = track.artist || '';
    const cover = track.cover_image_url || track.cover || '';

    function handleFav(e) {
        e.stopPropagation();
        toggle(track);
    }

    function handlePlay(e) {
        e.stopPropagation();
        logAction('play', { selected_track_key: track.track_key });
        play(track);
    }

    return (
        <div className="search-grid-card" onClick={() => onClick?.(track)}>
            <div className="search-grid-cover">
                {cover
                    ? <img src={cover} alt={title} loading="lazy" />
                    : <div className="search-grid-cover-placeholder" />
                }
                <div className="search-grid-gradient" />
                <div className="search-grid-info">
                    <div className="search-grid-title">{title}</div>
                    <div className="search-grid-artist">{artist}</div>
                </div>
                <button
                    className={`cover-action-btn search-grid-heart ${isFav ? 'favorited' : ''}`}
                    onClick={handleFav}
                >
                    <svg viewBox="0 0 24 24" width="14" height="14" fill={isFav ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z" />
                    </svg>
                </button>
                <button className="cover-action-btn search-grid-play" onClick={handlePlay}>
                    <svg viewBox="0 0 24 24" width="14" height="14" fill="currentColor">
                        <polygon points="5,3 19,12 5,21" />
                    </svg>
                </button>
            </div>
        </div>
    );
}
