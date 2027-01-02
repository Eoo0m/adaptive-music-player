import { useEffect } from 'react';
import { useStore } from '../store';
import { fetchMe } from '../api';

export function useAuth() {
  const { authToken, setAuthToken, setCurrentUser } = useStore();

  useEffect(() => {
    // Pick up token from OAuth callback URL
    const params = new URLSearchParams(window.location.search);
    const urlToken = params.get('token');
    if (urlToken) {
      setAuthToken(urlToken);
      window.history.replaceState({}, '', window.location.pathname);
    }
  }, [setAuthToken]);

  useEffect(() => {
    const token = authToken;
    if (!token) return;
    fetchMe(token)
      .then(user => setCurrentUser({ ...user, login_type: (user.login_type as 'apple' | 'google' | undefined) }))
      .catch(() => {
        setAuthToken(null);
        setCurrentUser(null);
      });
  }, [authToken, setAuthToken, setCurrentUser]);

  function logout() {
    useStore.getState().setAuthToken(null);
    useStore.getState().setCurrentUser(null);
    window.location.reload();
  }

  return { logout };
}
