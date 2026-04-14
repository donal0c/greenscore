const CIRCUMFERENCE = 2 * Math.PI * 44;

export function gradeColor(grade) {
  return (
    {
      A: '#93f2a8',
      B: '#b8ef6a',
      C: '#f6c76f',
      D: '#ff9a62',
      F: '#ff7f79',
    }[grade] || '#93f2a8'
  );
}

export function factorTone(score) {
  if (score >= 80) {
    return ['#93f2a8', '#3ddc84'];
  }
  if (score >= 65) {
    return ['#d0f58d', '#9bd852'];
  }
  if (score >= 50) {
    return ['#f9da84', '#f6b95a'];
  }
  if (score >= 35) {
    return ['#ffbc75', '#ff8e53'];
  }
  return ['#ff9f9a', '#ff6f7a'];
}

export function buildFactorMarkup(factor, index) {
  const [toneStart, toneEnd] = factorTone(factor.raw_score);

  return `
    <article class="factor-card" style="--factor-delay:${index * 60}ms">
      <div class="factor-topline">
        <div class="factor-title">
          <strong>${factor.name}</strong>
          <span>${factor.detail}</span>
        </div>
        <div class="factor-score">
          <strong>${factor.raw_score}/100</strong>
          <span>${factor.weighted} weighted pts</span>
        </div>
      </div>
      <div class="factor-meter" aria-hidden="true">
        <div
          class="factor-meter-fill"
          style="--score-width:${factor.raw_score}%;--tone-start:${toneStart};--tone-end:${toneEnd}"
        ></div>
      </div>
      <div class="factor-bottomline">
        <span class="factor-weight">${factor.weight}% of total score</span>
      </div>
    </article>
  `;
}

export function buildSummaryMarkup(result) {
  const color = gradeColor(result.grade);
  const scoreDescriptor =
    result.grade === 'A'
      ? 'Strong sustainability profile across the measured signals.'
      : result.grade === 'B'
        ? 'Solid baseline with a few levers still holding the score down.'
        : result.grade === 'C'
          ? 'Mixed sustainability picture with noticeable trade-offs.'
          : result.grade === 'D'
            ? 'Several weak signals are dragging the address below average.'
            : 'The current factor mix points to a poor sustainability outlook.';

  return `
    <div class="score-ring">
      <svg viewBox="0 0 120 120" aria-hidden="true">
        <circle class="ring-glow" cx="60" cy="60" r="44"></circle>
        <circle class="ring-track" cx="60" cy="60" r="44"></circle>
        <circle
          class="ring-progress"
          cx="60"
          cy="60"
          r="44"
          data-score="${result.total}"
          style="stroke:${color};stroke-dasharray:${CIRCUMFERENCE};stroke-dashoffset:${CIRCUMFERENCE}"
        ></circle>
      </svg>
      <div class="score-core">
        <strong style="color:${color}">${result.total}</strong>
        <span>Grade ${result.grade}</span>
      </div>
    </div>
    <div class="score-copy">
      <div>
        <div class="eyebrow">Score summary</div>
        <h2 id="summary-title">Grade ${result.grade} for ${result.address}</h2>
      </div>
      <div class="score-address">${scoreDescriptor}</div>
      <div class="score-badges">
        <span class="score-badge">Total ${result.total}/100</span>
        <span class="score-badge">5 contributing factors</span>
        ${result.mock ? '<span class="score-badge" data-variant="mock">Mock data</span>' : ''}
      </div>
      <p>
        Use the weighted breakdown below to spot what is driving the score up, what is acting as
        drag, and whether the property fits your threshold for a low-impact location.
      </p>
      <div class="insights-grid">
        ${result.factors
          .slice()
          .sort((left, right) => right.weighted - left.weighted)
          .slice(0, 3)
          .map(
            (factor) => `
              <article class="insight-tile">
                <strong>${factor.name}</strong>
                <span>${factor.detail}</span>
              </article>
            `,
          )
          .join('')}
      </div>
    </div>
  `;
}

export function buildFactorsMarkup(result) {
  return `
    <div class="section-heading">
      <div>
        <h3 id="factors-title">Weighted factor breakdown</h3>
        <p>
          Every row shows the raw score, its weighted contribution to the final total, and the
          source detail that supports it.
        </p>
      </div>
    </div>
    <div class="factor-list">
      ${result.factors.map((factor, index) => buildFactorMarkup(factor, index)).join('')}
    </div>
  `;
}

export function animateGauge(container, total) {
  const ring = container.querySelector('.ring-progress');
  if (!ring) {
    return;
  }

  const targetOffset = CIRCUMFERENCE - (Math.max(0, Math.min(100, total)) / 100) * CIRCUMFERENCE;

  requestAnimationFrame(() => {
    ring.style.strokeDashoffset = String(targetOffset);
  });
}

export function renderResult(result, elements) {
  elements.result.innerHTML = `
    <div class="results-kicker">
      <span>Latest lookup</span>
      <strong>${result.address}</strong>
    </div>
    <div class="placeholder-state">
      <strong>GreenScore ${result.total} / Grade ${result.grade}</strong>
      <p>
        Weighted contributions are now loaded below. The score ring and factor bars update
        immediately so you can compare addresses without leaving the page.
      </p>
    </div>
  `;

  elements.summary.hidden = false;
  elements.summary.innerHTML = buildSummaryMarkup(result);

  elements.factors.hidden = false;
  elements.factors.innerHTML = buildFactorsMarkup(result);

  animateGauge(elements.summary, result.total);
}

export function renderLoading(elements) {
  elements.result.innerHTML = `
    <div class="loading-state">
      <strong>Scoring address</strong>
      <p>Collecting the five factors and translating them into the weighted GreenScore model.</p>
    </div>
  `;
}

export function renderError(message, elements) {
  elements.result.innerHTML = `
    <div class="error-state" role="alert">
      <strong>Unable to score this address</strong>
      <p>${message}</p>
    </div>
  `;
}

export async function requestScore(address) {
  const response = await fetch(`/api/score/${encodeURIComponent(address)}`);
  const data = await response.json();

  if (!response.ok) {
    throw new Error(data.error || 'Unknown error');
  }

  return data;
}

export function mountApp(doc = document) {
  const form = doc.getElementById('score-form');
  const addressInput = doc.getElementById('addr');
  const button = doc.getElementById('btn');
  const result = doc.getElementById('result');
  const summary = doc.getElementById('summary');
  const factors = doc.getElementById('factors');

  if (!(form instanceof HTMLFormElement)) {
    return null;
  }

  const elements = { result, summary, factors };

  form.addEventListener('submit', async (event) => {
    event.preventDefault();

    const address = addressInput?.value.trim() || '';
    if (!address || !result || !summary || !factors || !(button instanceof HTMLButtonElement)) {
      return;
    }

    button.disabled = true;
    renderLoading(elements);

    try {
      const score = await requestScore(address);
      renderResult(score, elements);
    } catch (error) {
      renderError(error instanceof Error ? error.message : 'Unknown error', elements);
    } finally {
      button.disabled = false;
    }
  });

  return elements;
}

mountApp();
