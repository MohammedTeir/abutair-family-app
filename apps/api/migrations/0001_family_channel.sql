-- The family-wide chat channel. Every active user can read and write it (see routes/social.ts).
INSERT OR IGNORE INTO conversations (id, kind, title) VALUES ('family-channel', 'channel', 'قناة العائلة');
