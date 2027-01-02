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
            <div className={`fav-profile-card${currentUser ? '' : ' hidden'}`} id="favProfileCard">
                <img className="fav-profile-img" id="favProfileImg" src={currentUser?.profile_image_url || ''} alt="" />
                <span className="fav-profile-name" id="favProfileName">{currentUser?.display_name || ''}</span>
            </div>

            {lastFavorites.length > 0 && (
                <div className="search-home-grid">
                    {lastFavorites.map((track) => (
                        <TrackCard key={track.track_key} track={track} />
                    ))}
                </div>
            )}
        </div>
    );
}
