import { useStore } from '../store';
import { useMusicKit } from '../hooks/useMusicKit';

export function PlayerWidget() {
    const {
        playerCurrentTrack: track,
        playerIsPlaying,
        currentTab,
        lastMapData,
    } = useStore();
    const { togglePlayPause } = useMusicKit();

    if (!track) return null;

    const cover = track.cover_image_url || track.cover || '';
    const title = track.title || track.track_name || '';
    const artist = track.artist || '';
    const mapActive = currentTab === 'map' && !!lastMapData;

    return (
        <div className={`player-widget ${playerIsPlaying ? 'is-playing' : ''}`} id="playerWidget">
            <div className="player-widget-inner">
                <div className="player-album-art-wrap">
                    {cover
                        ? <img id="playerAlbumArt" className="player-album-art" src={cover} alt={title} />
                        : <div id="playerAlbumPlaceholder" className="player-album-placeholder" />
                    }
                </div>
                <div className="player-info">
                    <div className="player-title">{title}</div>
                    <div className="player-artist">{artist}</div>
                </div>
                <div className="player-controls">
                    <button
                        className="player-btn player-play-pause"
                        onClick={togglePlayPause}
                    >
                        {playerIsPlaying
                            ? <svg id="playerPauseIcon" viewBox="0 0 24 24" width="20" height="20" fill="currentColor"><rect x="6" y="4" width="4" height="16"/><rect x="14" y="4" width="4" height="16"/></svg>
                            : <svg id="playerPlayIcon" viewBox="0 0 24 24" width="20" height="20" fill="currentColor"><polygon points="5,3 19,12 5,21"/></svg>
                        }
                    </button>
                    <button
                        className="player-btn"
                        id="playerNext"
                        disabled={!mapActive}
                        onClick={() => window._playerNextSimilar?.()}
                    >
                        <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                            <polygon points="5,4 15,12 5,20"/><line x1="19" y1="5" x2="19" y2="19"/>
                        </svg>
                    </button>
                </div>
            </div>
        </div>
    );
}
