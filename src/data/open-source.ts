// Snapshot on 1 January 2027. Counts exclude drafts, my account, school projects and the automated theme gallery.
export const openSource = {
  open: 155,
  openRepos: 67,
  tone: 74,
  merged: 48,
  mergedRepos: 21,
  links: {
    open: 'https://github.com/search?q=author%3AMajkey25+is%3Apr+is%3Aopen+draft%3Afalse+is%3Apublic+-user%3AMajkey25+-org%3AStudentTraineeCenter+-repo%3ASunkenInTime%2Ft3-themes&type=pullrequests',
    tone: 'https://github.com/search?q=author%3AMajkey25+is%3Apr+org%3Atone-3000+is%3Aopen+draft%3Afalse+is%3Apublic&type=pullrequests',
    merged:
      'https://github.com/search?q=author%3AMajkey25+is%3Apr+is%3Amerged+is%3Apublic+-user%3AMajkey25+-org%3AStudentTraineeCenter+-repo%3ASunkenInTime%2Ft3-themes&type=pullrequests',
    footswitch: 'https://github.com/tone-3000/tone3000-plugin/pull/453',
    loops: 'https://github.com/tone-3000/tone3000-plugin/pull/426',
    presets: 'https://github.com/tone-3000/tone3000-plugin/pull/486',
    jest: 'https://github.com/jestjs/jest/pull/16956',
    argus: 'https://github.com/Ray-lea/Argus/pull/645',
  },
} as const;
