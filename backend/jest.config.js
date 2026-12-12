module.exports = {
  moduleFileExtensions: ['js', 'json', 'ts'],
  rootDir: 'src',
  testRegex: '.*\\.spec\\.ts$',
  transform: {
    '^.+\\.ts$': 'ts-jest',
  },
  collectCoverageFrom: ['**/*.(t|j)s'],
  coverageDirectory: '../coverage',
  testEnvironment: 'node',
  // En serie: varias suites comparten el `ssh` falso (sus señales y su log son ficheros únicos) y en paralelo se pisarían.
  maxWorkers: 1,
  // `ssh` falso en el PATH para todos los tests (ver test/global-setup.js).
  globalSetup: '<rootDir>/../test/global-setup.js',
  globalTeardown: '<rootDir>/../test/global-teardown.js',
};
