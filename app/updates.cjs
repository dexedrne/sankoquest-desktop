'use strict';

const repo = 'dexedrne/sankoquest-desktop';
const releaseFeed = 'https://api.github.com/repos/' + repo + '/releases?per_page=20';
const releasePage = 'https://github.com/' + repo + '/releases/tag/';
const tagPattern = /^v\d{1,6}\.\d{1,6}\.\d{1,6}$/;
const targets = {
  'win32-x64': 'win-x64.zip',
  'linux-x64': 'linux-x64.tar.gz',
  'darwin-arm64': 'mac-arm64.zip',
  'darwin-x64': 'mac-x64.zip',
};

function compareTags(left, right) {
  const a = left.slice(1).split('.').map(Number);
  const b = right.slice(1).split('.').map(Number);
  return a[0] - b[0] || a[1] - b[1] || a[2] - b[2];
}

function newestCompatibleRelease(releases, platform, arch) {
  const target = targets[platform + '-' + arch];
  if (!target || !Array.isArray(releases)) return null;
  let latest = null;
  for (const release of releases) {
    const tag = release?.tag_name;
    if (release?.draft !== false || typeof tag !== 'string' || !tagPattern.test(tag) ||
        !Array.isArray(release.assets)) continue;
    const filename = 'SankoQuest-Desktop-' + tag.slice(1) + '-' + target;
    if (release.assets.some(asset => asset?.name === filename && asset.state === 'uploaded') &&
        (latest === null || compareTags(tag, latest.tag) > 0)) {
      const body = typeof release.body === 'string' ? release.body.trim() : '';
      const notes = body.length > 1600 ? body.slice(0, 1600).trimEnd() + '…' : body;
      latest = { tag, notes };
    }
  }
  return latest;
}

module.exports = { releaseFeed, releasePage, compareTags, newestCompatibleRelease };
