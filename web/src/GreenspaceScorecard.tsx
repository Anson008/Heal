import { scorecard, type Metrics } from "./scorecard";

const format = (value: number) =>
  value.toLocaleString("en-US", {
    maximumFractionDigits: Math.abs(value) >= 100 ? 0 : 1,
    minimumFractionDigits: Math.abs(value) >= 100 ? 0 : 1,
  });

export default function GreenspaceScorecard({
  before,
  after,
}: {
  before: Metrics;
  after?: Metrics;
}) {
  const rows = scorecard(before, after);
  const priorities = rows.filter((row) => row.currentScore < 50).slice(0, 2);
  return (
    <section
      id="scorecard"
      className="wb-card"
      aria-labelledby="scorecard-title"
    >
      <div className="wb-card-heading">
        <div>
          <h2 id="scorecard-title">Greenspace form scorecard</h2>
          <p>
            Six morphology metrics, ranked weakest first, with design moves to
            improve each
          </p>
        </div>
      </div>
      <div className="wb-score-summary">
        <p>
          Weakest dimension of the {after ? "proposed" : "uploaded"} plan:{" "}
          <strong>{rows[0].label.toLowerCase()}</strong>, with an approximate
          reference score of {rows[0].currentScore}/100. Scores use the design's
          preferred direction for each metric; they are not health predictions.
        </p>
        <div className="wb-score-legend">
          {after && (
            <span>
              <i className="wb-marker wb-marker-before" /> Existing
            </span>
          )}
          <span>
            <i className="wb-marker wb-marker-after" />{" "}
            {after ? "Proposed" : "Plan"}
          </span>
        </div>
      </div>
      <div>
        {rows.map((row) => {
          const priority = priorities.findIndex((item) => item.key === row.key);
          const category =
            row.currentScore >= 60
              ? "Strong"
              : row.currentScore >= 40
                ? "Typical"
                : "Weak";
          const delta = row.currentScore - row.beforeScore;
          return (
            <article
              className={`wb-score-row${priority >= 0 ? " wb-score-priority" : ""}`}
              key={row.key}
            >
              <div className="wb-score-name">
                {priority >= 0 && (
                  <span className="wb-score-badge">
                    Priority {priority + 1}
                  </span>
                )}
                <strong>{row.label}</strong>
                <small>
                  {row.key} · {row.direction > 0 ? "↑ higher" : "↓ lower"}{" "}
                  preferred
                </small>
              </div>
              <div className="wb-score-measure">
                <div className="wb-score-top">
                  <span>
                    <strong>{format(row.current)}</strong> {row.unit}
                    {after && (
                      <span className="wb-score-previous">
                        {" "}
                        · was {format(row.before)}
                      </span>
                    )}
                  </span>
                  <span
                    className={`wb-score-category wb-score-${category.toLowerCase()}`}
                  >
                    {category}
                  </span>
                </div>
                <div
                  className="wb-score-track"
                  role="img"
                  aria-label={`${row.label}: ${after ? `existing score ${row.beforeScore}, proposed score ` : "score "}${row.currentScore} out of 100`}
                >
                  <span className="wb-score-mid" />
                  {after && (
                    <i
                      className="wb-marker wb-marker-before"
                      style={{ left: `${row.beforeScore}%` }}
                    />
                  )}
                  <i
                    className="wb-marker wb-marker-after"
                    style={{ left: `${row.currentScore}%` }}
                  />
                </div>
                <div className="wb-score-caption">
                  Healthier than <strong>{row.currentScore}%</strong> of
                  neighborhoods
                  {after && (
                    <>
                      {" "}
                      <span
                        className={
                          delta >= 0
                            ? "wb-score-delta-up"
                            : "wb-score-delta-down"
                        }
                      >
                        ({delta >= 0 ? "+" : ""}
                        {delta} pts)
                      </span>
                    </>
                  )}
                </div>
              </div>
              <div className="wb-score-advice">
                <p>{row.recommendation}</p>
                <small>{row.research}</small>
              </div>
            </article>
          );
        })}
      </div>
      <p className="wb-score-note">
        Percentiles compare each metric with the 4,080 training tracts (Table 3
        means and SDs, normal approximation). Evidence at the census-tract /
        neighborhood scale: Wang & Tassinary (2019) Lancet Planetary Health;
        Wang & Tassinary (2024) Landscape and Urban Planning 242, 104934; Shen &
        Lung (2016, 2017); He et al. (2021, 2022); Yeh et al. (2020). Effects
        are associations from observational studies and should guide, not
        replace, design judgment.
      </p>
    </section>
  );
}
