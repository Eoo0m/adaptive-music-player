import { useStore } from '../store';
import { useMusicKit } from '../hooks/useMusicKit';

export function PlayerWidget() {
    const {
        playerCurrentTrack: track,
        playerIsPlaying,
        currentTab,
        lastMapData,
    } = useStore();
    const { togglePlayPause, nextSimilar } = useMusicKit();

    if (!track) return null;

    const cover = track.cover_image_url || track.cover || '';
    const title = track.title || track.track_name || '';
    const mapActive = currentTab === 'map' && !!lastMapData;

    return (
        <div className={`player-widget ${playerIsPlaying ? 'is-playing' : ''}`} id="playerWidget">
            {/* 기본 뷰: 세로 버튼들 */}
            <div className="player-collapsed-view" id="playerCollapsedView">
                <button className="player-btn" id="playerPlayPause" onClick={togglePlayPause} title="재생/일시정지">
                    {playerIsPlaying ? (
                        <svg id="playerPauseIcon" viewBox="0 0 24 24" width="22" height="22" fill="currentColor">
                            <rect x="6" y="4" width="4" height="16"/>
                            <rect x="14" y="4" width="4" height="16"/>
                        </svg>
                    ) : (
                        <svg id="playerPlayIcon" viewBox="0 0 24 24" width="22" height="22" fill="currentColor">
                            <polygon points="5,3 19,12 5,21"/>
                        </svg>
                    )}
                </button>
                <div className="player-album-wrap">
                    <img
                        className="player-album-art"
                        id="playerAlbumArt"
                        src={cover}
                        alt={title}
                        style={{ display: cover ? 'block' : 'none' }}
                    />
                    <div className="player-album-placeholder" id="playerAlbumPlaceholder" style={{ display: cover ? 'none' : 'flex' }}>
                        <svg viewBox="0 0 24 24" width="32" height="32" fill="none" stroke="currentColor" strokeWidth="1.5" opacity="0.4">
                            <circle cx="12" cy="12" r="10"/>
                            <circle cx="12" cy="12" r="3"/>
                            <line x1="12" y1="2" x2="12" y2="9"/>
                        </svg>
                    </div>
                </div>
                <div className="player-next-wrap">
                    <button
                        className="player-btn"
                        id="playerNext"
                        disabled={!mapActive}
                        onClick={nextSimilar}
                        title="유사곡"
                    >
                        <svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor">
                            <polygon points="5,4 15,12 5,20"/>
                            <rect x="16" y="4" width="3" height="16"/>
                        </svg>
                    </button>
                    <button
                        className="player-btn player-btn-shuffle"
                        id="playerShuffle"
                        disabled={!mapActive}
                        title="다른 곡"
                    >
                        <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                            <polyline points="16 3 21 3 21 8"/>
                            <line x1="4" y1="20" x2="21" y2="3"/>
                            <polyline points="21 16 21 21 16 21"/>
                            <line x1="4" y1="4" x2="9" y2="9"/>
                        </svg>
                    </button>
                    <div className="player-next-loading hidden" id="playerNextLoading">
                        <span/><span/><span/>
                    </div>
                </div>
                <div className="player-drag-handle" id="playerDragHandle">
                    <span/>
                </div>
            </div>

            {/* 확장 뷰 */}
            <div className="player-expanded-view hidden" id="playerExpandedView">
                <div className="player-exp-main">
                    <div className="player-exp-cover-wrap" onClick={togglePlayPause}>
                        <img className="player-exp-cover" id="playerExpCover" src={cover} alt={title}/>
                        <div className="player-exp-play-icon" id="playerExpPlayIcon">
                            <svg viewBox="0 0 24 24" width="28" height="28" fill="currentColor"><polygon points="5,3 19,12 5,21"/></svg>
                        </div>
                    </div>
                    <div className="player-exp-right">
                        <div className="player-exp-row">
                            <svg viewBox="0 0 24 24" width="14" height="14" fill="currentColor" className="player-exp-icon-next">
                                <polygon points="5,4 15,12 5,20"/><rect x="16" y="4" width="3" height="16"/>
                            </svg>
                            <div className="player-exp-tracks" id="playerExpNextTracks"/>
                        </div>
                        <div className="player-exp-row">
                            <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="#6699ff" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="player-exp-icon-dyn">
                                <polyline points="16 3 21 3 21 8"/><line x1="4" y1="20" x2="21" y2="3"/>
                                <polyline points="21 16 21 21 16 21"/><line x1="4" y1="4" x2="9" y2="9"/>
                            </svg>
                            <div className="player-exp-tracks" id="playerExpDynTracks"/>
                        </div>
                    </div>
                </div>
                <div className="player-drag-handle player-drag-handle-close" id="playerDragHandleClose">
                    <span/>
                </div>
            </div>
        </div>
    );
}
