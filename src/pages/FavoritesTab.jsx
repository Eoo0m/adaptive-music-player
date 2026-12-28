import { useEffect } from 'react';
import { useStore } from '../store';
import { useFavorites } from '../hooks/useFavorites';
import { TrackCard } from '../components/TrackCard';

export function FavoritesTab() {
    const { currentUser } = useStore();
    const { lastFavorites, load } = useFavorites();

    useEffect(() => { load(); }, []);

    return (
        <div className="favorites-view" id="favoritesView">
            {currentUser && (
                <div className="fav-profile-card" id="favProfileCard">
                    <img className="fav-profile-img" src={currentUser.profile_image_url || ''} alt="" />
                    <div>
                        <div className="fav-profile-name">{currentUser.display_name || currentUser.email}</div>
                    </div>
                </div>
            )}

            {lastFavorites.length === 0 ? (
                <p className="fav-empty">아직 저장한 곡이 없어요.</p>
            ) : (
                <div className="search-home-grid">
                    {lastFavorites.map((track) => (
                        <TrackCard key={track.track_key} track={track} />
                    ))}
                </div>
            )}
        </div>
    );
}
