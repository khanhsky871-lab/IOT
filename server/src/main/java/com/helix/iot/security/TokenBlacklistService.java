package com.helix.iot.security;

import org.springframework.stereotype.Service;

import java.util.Date;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

@Service
public class TokenBlacklistService {

    private final Map<String, Long> blacklistedTokens = new ConcurrentHashMap<>();

    public void blacklistToken(String token, Date expiration) {
        if (token != null && !token.isBlank()) {
            long expTime = (expiration != null) ? expiration.getTime() : (System.currentTimeMillis() + 86400000L);
            blacklistedTokens.put(token, expTime);
        }
        cleanupExpiredTokens();
    }

    public boolean isBlacklisted(String token) {
        if (token == null || token.isBlank()) {
            return false;
        }
        Long expTime = blacklistedTokens.get(token);
        if (expTime == null) {
            return false;
        }
        if (System.currentTimeMillis() > expTime) {
            blacklistedTokens.remove(token);
            return false;
        }
        return true;
    }

    private void cleanupExpiredTokens() {
        long now = System.currentTimeMillis();
        blacklistedTokens.entrySet().removeIf(entry -> now > entry.getValue());
    }
}