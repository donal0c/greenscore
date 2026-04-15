const BASE_URL = process.env.GREEN_SCORE_BASE_URL ?? "http://localhost:4321";

const cases = [
  { input: "A94 VP03", min: 0, max: 100, expect400: false },
  { input: "H91 E1XY", min: 0, max: 100, expect400: false },
  { input: "P51 Y070", min: 0, max: 100, expect400: false },
  { input: "Grafton Street, Dublin 2", min: 0, max: 100, expect400: false },
  { input: "Achill Island, Co. Mayo", min: 0, max: 100, expect400: false },
  { input: "Clontarf, Dublin 3", min: 0, max: 100, expect400: false },
  { input: "Limerick City Centre", min: 0, max: 100, expect400: false },
  { input: "ZZZZZZ", expect400: true },
  { input: "", expect400: true },
];

for (const testCase of cases) {
  const url = testCase.input
    ? `${BASE_URL}/api/score/${encodeURIComponent(testCase.input)}`
    : `${BASE_URL}/api/score`;
  const response = await fetch(url);
  const raw = await response.text();
  const payload = raw ? JSON.parse(raw) : {};

  if (testCase.expect400) {
    if (response.status !== 400) {
      throw new Error(`Expected 400 for "${testCase.input}" but received ${response.status}`);
    }
    console.log(`400 OK | ${JSON.stringify(testCase.input)}`);
    continue;
  }

  if (!response.ok) {
    throw new Error(`Expected success for "${testCase.input}" but received ${response.status}`);
  }

  const total = payload.total;
  const min = testCase.min ?? 0;
  const max = testCase.max ?? 100;
  const factorScores = Object.values(
    payload.factors as Record<string, { score: number }>,
  ).map((factor) => factor.score);

  if (typeof total !== "number" || total < min || total > max) {
    throw new Error(`Unexpected total for "${testCase.input}": ${total}`);
  }

  if (factorScores.some((score) => score < 0 || score > 100)) {
    throw new Error(`Invalid factor score for "${testCase.input}"`);
  }

  console.log(
    `${testCase.input || "<empty>"} | total=${payload.total} grade=${payload.grade} degraded=${payload.degraded}`,
  );
}

export {};
