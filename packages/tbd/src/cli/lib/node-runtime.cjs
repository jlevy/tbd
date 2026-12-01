'use strict';

const MINIMUM_NODE_VERSION = '22.12.0';

/** Pure comparison shared by the bootstrap and generated shell launchers. */
function supportsVersion(version, minimumVersion) {
  const match = /^(\d+)\.(\d+)\.(\d+)(-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/u.exec(version);
  if (match === null) {
    return false;
  }
  const current = match.slice(1, 4).map(Number);
  const minimum = minimumVersion.split('.').map(Number);
  for (let index = 0; index < minimum.length; index += 1) {
    if (current[index] !== minimum[index]) {
      return current[index] > minimum[index];
    }
  }
  return !match[4]?.startsWith('-');
}

function supportsNodeVersion(version) {
  return supportsVersion(version, MINIMUM_NODE_VERSION);
}

// The pure function has no closed-over state, so its source can run in a generated
// standalone script before the installed CLI or npm is started.
const NODE_RUNTIME_GUARD_JS =
  `if (!(${supportsVersion.toString()})(process.versions.node, ${JSON.stringify(MINIMUM_NODE_VERSION)})) {` +
  `console.error('[tbd] tbd requires Node.js ${MINIMUM_NODE_VERSION} or newer; current runtime is ' + process.versions.node + '. Upgrade Node.js before running tbd.'); process.exit(1);}`;

module.exports = {
  MINIMUM_NODE_VERSION,
  supportsNodeVersion,
  NODE_RUNTIME_GUARD_JS,
  VERSION_COMPARISON_JS: supportsVersion.toString(),
};
