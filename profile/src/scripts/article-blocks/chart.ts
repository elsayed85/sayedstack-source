// Client behaviour for Chart blocks in post bodies; loaded by ../article-blocks.ts.
type ChartData = {
  type: 'bar' | 'line' | 'doughnut';
  labels: string[];
  series: { label: string; data: number[] }[];
};

let chartPromise: Promise<typeof import('chart.js').Chart> | undefined;

function loadChart() {
  chartPromise ??= import('chart.js').then(
    ({
      Chart,
      BarController,
      LineController,
      DoughnutController,
      BarElement,
      LineElement,
      PointElement,
      ArcElement,
      CategoryScale,
      LinearScale,
      Tooltip,
      Legend,
      Filler,
    }) => {
      Chart.register(
        BarController,
        LineController,
        DoughnutController,
        BarElement,
        LineElement,
        PointElement,
        ArcElement,
        CategoryScale,
        LinearScale,
        Tooltip,
        Legend,
        Filler,
      );
      return Chart;
    },
  );
  return chartPromise;
}

const charts = document.querySelectorAll<HTMLElement>('[data-article-chart]');
const brandStyles = getComputedStyle(document.documentElement);
const color = (name: string) => brandStyles.getPropertyValue(`--${name}`).trim();
const colors = ['coral', 'blue', 'yellow', 'mint', 'lilac'].map(color);
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

async function drawChart(figure: HTMLElement) {
  const canvas = figure.querySelector('canvas');
  if (!canvas) return;
  const ChartJS = await loadChart();
  const data = JSON.parse(figure.dataset.articleChart ?? '{}') as ChartData;
  new ChartJS(canvas, {
    type: data.type,
    data: {
      labels: data.labels,
      datasets: data.series.map((item, index) => ({
        label: item.label,
        data: item.data,
        backgroundColor:
          data.type === 'doughnut'
            ? data.labels.map((_, i) => colors[i % colors.length])
            : colors[index % colors.length],
        borderColor: color('ink'),
        borderWidth: 2,
        tension: 0.3,
        fill: false,
      })),
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      animation: reducedMotion ? false : { duration: 650 },
      plugins: { legend: { position: 'bottom' } },
      scales:
        data.type === 'doughnut'
          ? {}
          : {
              x: { grid: { display: false }, ticks: { color: color('ink') } },
              y: { beginAtZero: true, ticks: { color: color('ink') } },
            },
    },
  });
}

if ('IntersectionObserver' in window) {
  const observer = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        drawChart(entry.target as HTMLElement);
        observer.unobserve(entry.target);
      }
    },
    { rootMargin: '150px' },
  );
  charts.forEach((chart) => observer.observe(chart));
} else {
  charts.forEach(drawChart);
}

export {};
