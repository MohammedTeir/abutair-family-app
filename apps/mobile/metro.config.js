// Metro watches the shared package so the app and the API use the same Zod schemas and rules.
const { getDefaultConfig } = require('expo/metro-config');
const path = require('path');
const config = getDefaultConfig(__dirname);
config.watchFolders = [path.resolve(__dirname, '../../packages/shared')];
config.resolver.extraNodeModules = { '@abutair/shared': path.resolve(__dirname, '../../packages/shared/src') };
// Modules imported by the shared package resolve from the app's own node_modules (one copy of zod in the bundle).
config.resolver.nodeModulesPaths = [path.resolve(__dirname, 'node_modules')];
module.exports = config;
