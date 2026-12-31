module.exports = {
  testEnvironment: "node",
  testMatch: ["<rootDir>/tests/integration/**/*.test.cjs"],
  transform: {
    "^.+\\.tsx?$": "<rootDir>/tests/jest/typescript-transformer.cjs",
  },
  moduleNameMapper: {
    "^@/(.*)$": "<rootDir>/src/$1",
    "^@tanstack/react-router$": "<rootDir>/tests/jest/tanstack-router.mock.cjs",
    "^.*\\/routine\\.csv\\?raw$": "<rootDir>/tests/jest/routine-csv.mock.cjs",
    "^.*\\/rooms\\.csv\\?raw$": "<rootDir>/tests/jest/rooms-csv.mock.cjs",
  },
  clearMocks: true,
  restoreMocks: true,
};
