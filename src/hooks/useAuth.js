import { useEffect } from 'react';
import { useStore } from '../store';
import { fetchMe } from '../api';

export function useAuth() {
    const { authToken, setAuthToken, setCurrentUser } = useStore();

    useEffect(() => {
        // OAuth 콜백 토큰 처리
        const params = new URLSearchParams(window.location.search);
        const token = params.get('token');
        if (token) {
            setAuthToken(token);
            window.history.replaceState({}, '', window.location.pathname);
        }
    }, []);

    useEffect(() => {
        if (!authToken) return;
        fetchMe()
            .then((user) => {
                setCurrentUser(user);
                localStorage.setItem('login_type', user.login_type || 'google');
            })
            .catch(() => {
                setAuthToken(null);
                setCurrentUser(null);
            });
    }, [authToken]);

    function logout() {
        setAuthToken(null);
        setCurrentUser(null);
        window.location.reload();
    }

    return { authToken, logout };
}
