// Learn more https://docs.expo.dev/guides/customizing-metro
const path = require('path');
const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);

/**
 * Matches `dir` and everything inside it, with either path separator and either drive-letter case on
 * Windows. No regex flags: Metro merges every blockList pattern into one, so flags must match.
 */
function under(dir) {
  const parts = path.resolve(dir).split(/[\\/]/).map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  if (/^[a-z]:$/i.test(parts[0])) parts[0] = `[${parts[0][0].toLowerCase()}${parts[0][0].toUpperCase()}]:`;
  return new RegExp(`^${parts.join('[\\\\/]')}([\\\\/].*)?$`);
}

// server/ is the Cloudflare Worker package (own node_modules); the app never bundles it.
const existing = config.resolver.blockList;
config.resolver.blockList = [
  ...(Array.isArray(existing) ? existing : existing ? [existing] : []),
  under(path.join(__dirname, 'server')),
];

module.exports = config;
