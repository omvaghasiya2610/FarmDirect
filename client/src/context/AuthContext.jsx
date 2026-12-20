import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import api from '../services/api';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(() => {
    try {
      const saved = localStorage.getItem('farmdirect_user');
      return saved ? JSON.parse(saved) : null;
    } catch {
      return null;
    }
  });
  const [farmerProfile, setFarmerProfile] = useState(() => {
    try {
      const saved = localStorage.getItem('farmdirect_farmer_profile');
      return saved ? JSON.parse(saved) : null;
    } catch {
      return null;
    }
  });
  const [loading, setLoading] = useState(() => Boolean(localStorage.getItem('farmdirect_token')));

  const persistSession = useCallback((token, userData, profileData = null) => {
    if (token) {
      localStorage.setItem('farmdirect_token', token);
    }
    localStorage.setItem('farmdirect_user', JSON.stringify(userData));
    if (profileData) {
      localStorage.setItem('farmdirect_farmer_profile', JSON.stringify(profileData));
    } else {
      localStorage.removeItem('farmdirect_farmer_profile');
    }
    setUser(userData);
    setFarmerProfile(profileData);
  }, []);

  const clearSession = useCallback(() => {
    localStorage.removeItem('farmdirect_token');
    localStorage.removeItem('farmdirect_user');
    localStorage.removeItem('farmdirect_farmer_profile');
    setUser(null);
    setFarmerProfile(null);
  }, []);

  const refreshProfile = useCallback(async () => {
    const token = localStorage.getItem('farmdirect_token');
    if (!token) {
      setLoading(false);
      return null;
    }
    try {
      const res = await api.get('/auth/me');
      const { user: fetchedUser, farmerProfile: fetchedProfile } = res.data.data;
      persistSession(token, fetchedUser, fetchedProfile);
      return fetchedUser;
    } catch {
      clearSession();
      return null;
    } finally {
      setLoading(false);
    }
  }, [persistSession, clearSession]);

  useEffect(() => {
    refreshProfile();
  }, [refreshProfile]);

  const login = async (email, password) => {
    const res = await api.post('/auth/login', { email, password });
    const { token, user: loggedUser, farmerProfile: profile } = res.data.data;
    persistSession(token, loggedUser, profile);
    return { user: loggedUser, farmerProfile: profile };
  };

  const register = async (payload) => {
    const res = await api.post('/auth/register', payload);
    const { token, user: newUser, farmerProfile: profile } = res.data.data;
    persistSession(token, newUser, profile);
    return { user: newUser, farmerProfile: profile };
  };

  const updateProfile = async (payload) => {
    const res = await api.put('/auth/profile', payload);
    const { user: updatedUser, farmerProfile: updatedProfile } = res.data.data;
    const token = localStorage.getItem('farmdirect_token');
    persistSession(token, updatedUser, updatedProfile);
    return { user: updatedUser, farmerProfile: updatedProfile };
  };

  const syncSavedAddresses = useCallback((savedAddresses) => {
    setUser((prev) => {
      if (!prev) return prev;
      const updated = { ...prev, savedAddresses };
      localStorage.setItem('farmdirect_user', JSON.stringify(updated));
      return updated;
    });
  }, []);

  const logout = () => {
    const token = localStorage.getItem('farmdirect_token');
    if (token) {
      api.post('/auth/logout').catch(() => {});
    }
    clearSession();
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        farmerProfile,
        loading,
        isAuthenticated: Boolean(user),
        login,
        register,
        updateProfile,
        syncSavedAddresses,
        logout,
        refreshProfile,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export const useAuth = () => {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within an AuthProvider');
  return ctx;
};
