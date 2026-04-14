export interface ClientFactorResult {
  name: string;
  weight: number;
  raw_score: number;
  weighted: number;
  detail: string;
}

export interface ClientScoreResult {
  address: string;
  total: number;
  grade: string;
  mock: boolean;
  factors: ClientFactorResult[];
}

export function gradeColor(grade: string): string;
export function factorTone(score: number): [string, string];
export function buildFactorMarkup(factor: ClientFactorResult, index: number): string;
export function buildSummaryMarkup(result: ClientScoreResult): string;
export function buildFactorsMarkup(result: ClientScoreResult): string;
export function animateGauge(container: ParentNode, total: number): void;
export function renderResult(
  result: ClientScoreResult,
  elements: {
    result: HTMLElement;
    summary: HTMLElement;
    factors: HTMLElement;
  },
): void;
export function renderLoading(elements: { result: HTMLElement }): void;
export function renderError(message: string, elements: { result: HTMLElement }): void;
export function requestScore(address: string): Promise<ClientScoreResult>;
export function mountApp(doc?: Document): {
  result: HTMLElement | null;
  summary: HTMLElement | null;
  factors: HTMLElement | null;
} | null;
