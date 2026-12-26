const sections = {
  feat: 'Features',
  fix: 'Bug Fixes',
  hotfix: 'Bug Fixes',
  perf: 'Performance Improvements',
  refactor: 'Refactoring',
  docs: 'Documentation',
  revert: 'Reverts',
};

module.exports = {
  branches: ['main'],
  // Obsidian wants the tag to be the version itself, without "v".
  tagFormat: '${version}',
  plugins: [
    [
      '@semantic-release/commit-analyzer',
      {
        preset: 'conventionalcommits',
        releaseRules: [
          { breaking: true, release: 'major' },
          { type: 'feat', release: 'minor' },
          { type: 'fix', release: 'patch' },
          { type: 'hotfix', release: 'patch' },
          { type: 'perf', release: 'patch' },
          { type: 'refactor', release: 'patch' },
          { type: 'build', release: false },
          { type: 'ci', release: false },
          { type: 'docs', scope: 'readme', release: 'patch' },
          { type: 'style', release: false },
          { type: 'test', release: false },
          { type: 'chore', release: false },
        ],
      },
    ],
    [
      '@semantic-release/release-notes-generator',
      {
        preset: 'conventionalcommits',
        presetConfig: {
          // A type that releases must be listed here, or the notes of its release are empty.
          types: [
            ...Object.entries(sections).map(([type, section]) => ({ type, section })),
            ...['build', 'ci', 'style', 'test', 'chore'].map((type) => ({ type, hidden: true })),
          ],
        },
      },
    ],
    ['@semantic-release/changelog', { changelogFile: 'CHANGELOG.md' }],
    [
      '@semantic-release/exec',
      { prepareCmd: 'RELEASE_VERSION=${nextRelease.version} node scripts/sync-version.mjs && env -u GITHUB_TOKEN pnpm run build' },
    ],
    [
      '@semantic-release/git',
      {
        assets: ['CHANGELOG.md', 'package.json', 'manifest.json', 'versions.json'],
        message: 'chore(release): ${nextRelease.version} [skip ci]\n\n${nextRelease.notes}',
      },
    ],
    [
      '@semantic-release/github',
      {
        successComment: false,
        failComment: false,
        releasedLabels: false,
        assets: [{ path: 'main.js' }, { path: 'manifest.json' }],
      },
    ],
  ],
};
