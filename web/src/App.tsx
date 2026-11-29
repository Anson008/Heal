import { useEffect, useRef, useState, type FormEvent } from "react";
import { predict } from "./api";
import FeedbackModal from "./FeedbackModal";
import Tutorial, { type TutorialStep } from "./Tutorial";
import { useNavigate } from "./Router";
import SettingsModal from "./SettingsModal";
import Scorecard from "./GreenspaceScorecard";
import { METRICS, type Metrics } from "./scorecard";
import {
  getTutorialOnLaunch,
  loadTutorialOnLaunch,
  saveTutorialOnLaunch,
} from "./appSettings";
import {
  calculateImpact,
  calculateBurden,
  changeDirection,
  COMMUNITY_POPULATION,
  formatCost,
  parseCost,
  savingsBarPercent,
  tenYearSavings,
  totalBurden,
  totalImpact,
  unformatCost,
} from "./impact";
import beforeUrl from "./assets/before.jpeg";
import afterUrl from "./assets/after.jpeg";
import "./App.css";
import "./Workbench.css";

const OUTCOMES = {
  MHLTH: "Poor mental health",
  CHD: "Coronary heart disease",
  STROKE: "Stroke",
  DIABETES: "Diabetes",
  COPD: "COPD",
  LPA: "Physical inactivity",
} as const;
type Outcome = keyof typeof OUTCOMES;
const OUTCOME_DESCRIPTIONS: Record<Outcome, string> = {
  MHLTH: "≥14 poor mental-health days / month",
  CHD: "ever diagnosed",
  STROKE: "ever diagnosed",
  DIABETES: "ever diagnosed",
  COPD: "ever diagnosed",
  LPA: "no leisure-time activity · risk factor",
};
type Mode = "compare" | "single";
type Prediction = {
  prediction: number;
  prediction_interval: [number, number] | null;
  interval_confidence: number;
  warnings: string[];
  landscape_metrics: Metrics;
};
type Row = { outcome: Outcome; before: Prediction; after?: Prediction };
type Run = { mode: Mode; rows: Row[]; images: File[]; width: number };

const COSTS: Record<
  Outcome,
  { amount: string; year: string; source: string; url: string }
> = {
  MHLTH: {
    amount: "3729",
    year: "2006",
    source:
      "Pirraglia et al. (2011): incremental expenditure for psychological distress",
    url: "https://www.ajmc.com/view/ajmc_11may_pirraglia_319to328",
  },
  CHD: {
    amount: "4900",
    year: "2022",
    source:
      "AHRQ MEPS Statistical Brief #562: expenditure for treated heart disease",
    url: "https://meps.ahrq.gov/data_files/publications/st562/stat562.shtml",
  },
  STROKE: {
    amount: "4096",
    year: "2016",
    source: "MEPS 2009–2016: incremental annual cost of stroke",
    url: "https://pubmed.ncbi.nlm.nih.gov/37659191/",
  },
  DIABETES: {
    amount: "12022",
    year: "2022",
    source:
      "American Diabetes Association: medical spending attributable to diabetes",
    url: "https://diabetes.org/about-us/statistics/cost-diabetes",
  },
  COPD: {
    amount: "1795",
    year: "2019",
    source:
      "Pollack, Mannino et al. (2024): COPD-attributable excess medical cost",
    url: "https://www.healio.com/news/pulmonology/20240925/costs-attributable-to-copd-in-2029-projected-to-nearly-double-2019-estimated-costs",
  },
  LPA: {
    amount: "1313",
    year: "2012",
    source: "Carlson et al. (2015): excess spending for physical inactivity",
    url: "https://www.cdc.gov/nccdphp/dnpao/docs/carlson-physical-activity-and-healthcare-expenditures-final-508tagged.pdf",
  },
};

const INITIAL_COSTS: Record<Outcome, string> = {
  MHLTH: COSTS.MHLTH.amount,
  CHD: COSTS.CHD.amount,
  STROKE: COSTS.STROKE.amount,
  DIABETES: COSTS.DIABETES.amount,
  COPD: COSTS.COPD.amount,
  LPA: COSTS.LPA.amount,
};
const dollars = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  maximumFractionDigits: 2,
});
const residents = new Intl.NumberFormat("en-US", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});
const displayChange = (value: number) =>
  value !== 0 && Math.abs(value) < 0.005
    ? value.toPrecision(2)
    : value.toFixed(2);

const CITATION =
  "Wang, H., Tassinary, L. G., & Newman, G. D. (2024). Developing the health effect assessment of landscape (HEAL) Tool: Assessing the health effects of community greenspace morphology design on non-communicable diseases. Landscape and Urban Planning, 244, 104990. https://doi.org/10.1016/j.landurbplan.2023.104990";
const STEPS: TutorialStep[] = [
  {
    selector: '[data-tut="mode"]',
    title: "Comparison mode",
    body: "Compare two plans or estimate prevalence for a single plan.",
  },
  {
    selector: '[data-tut="imagery"]',
    title: "Plans",
    body: "Upload top-down images of the same site. Sample images are provided for testing.",
  },
  {
    selector: '[data-tut="location"]',
    title: "Site",
    body: "Enter the coordinates and dimensions of your site. Width is horizontal and length is vertical.",
  },
  {
    selector: '[data-tut="healthOutcome"]',
    title: "Health outcomes",
    body: "Select one or more outcomes. Predictions estimate tract-level prevalence, not individual diagnoses.",
  },
  {
    selector: '[data-tut="submit"]',
    title: "Run prediction",
    body: "Run the model to view predictions, warnings, and measured landscape metrics.",
    dismissOnClick: true,
  },
];

function isPrediction(value: unknown): value is Prediction {
  if (typeof value !== "object" || value === null) return false;
  const body = value as Record<string, unknown>;
  const metrics = body.landscape_metrics;
  return (
    typeof body.prediction === "number" &&
    Number.isFinite(body.prediction) &&
    typeof body.interval_confidence === "number" &&
    Number.isFinite(body.interval_confidence) &&
    (body.prediction_interval === null ||
      (Array.isArray(body.prediction_interval) &&
        body.prediction_interval.length === 2 &&
        body.prediction_interval.every(
          (v: unknown) => typeof v === "number" && Number.isFinite(v),
        ))) &&
    Array.isArray(body.warnings) &&
    body.warnings.every((v: unknown) => typeof v === "string") &&
    typeof metrics === "object" &&
    metrics !== null &&
    [...METRICS.map((m) => m.key), "CA"].every((key) => {
      const metric = (metrics as Record<string, unknown>)[key];
      return typeof metric === "number" && Number.isFinite(metric);
    })
  );
}

async function urlToFile(url: string, name: string): Promise<File> {
  const response = await fetch(url);
  if (!response.ok) throw new Error("Could not load the sample images.");
  const blob = await response.blob();
  return new File([blob], name, { type: blob.type });
}

async function resizeImage(
  file: File,
  width: number,
  height: number,
): Promise<File> {
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    await new Promise<void>((resolve, reject) => {
      image.onload = () => resolve();
      image.onerror = () =>
        reject(new Error(`Could not load ${file.name} as an image.`));
      image.src = url;
    });
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Canvas is not supported in this browser.");
    context.imageSmoothingQuality = "high";
    context.drawImage(image, 0, 0, width, height);
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, "image/png"),
    );
    if (!blob) throw new Error(`Could not resize ${file.name}.`);
    return new File([blob], "site.png", { type: "image/png" });
  } finally {
    URL.revokeObjectURL(url);
  }
}

function ImageInput({
  id,
  label,
  file,
  onChange,
}: {
  id: string;
  label: string;
  file: File | null;
  onChange: (file: File | null) => void;
}) {
  const image = useRef<HTMLImageElement>(null);
  useEffect(() => {
    if (!file || !image.current) return;
    const next = URL.createObjectURL(file);
    image.current.src = next;
    return () => URL.revokeObjectURL(next);
  }, [file]);
  return (
    <label className="wb-upload" htmlFor={id}>
      {file ? (
        <img ref={image} alt="" />
      ) : (
        <span className="wb-upload-placeholder" aria-hidden="true">
          +
        </span>
      )}
      <span>
        <strong>{label}</strong>
        <small>{file?.name ?? "Choose an image"}</small>
      </span>
      <input
        id={id}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        onChange={(e) => onChange(e.target.files?.[0] ?? null)}
      />
    </label>
  );
}

function PlanPreview({
  file,
  label,
  metrics,
  showMask,
  widthMeters,
}: {
  file: File;
  label: "Existing" | "Proposed" | "Plan";
  metrics: Metrics;
  showMask: boolean;
  widthMeters?: number;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    const url = URL.createObjectURL(file);
    const image = new Image();
    let active = true;
    image.onload = () => {
      if (!active || !canvas.current) return;
      const context = canvas.current.getContext("2d", {
        willReadFrequently: true,
      });
      if (!context) {
        setError("Image preview is unavailable in this browser.");
        return;
      }
      const scale = Math.min(1, 560 / Math.max(image.width, image.height));
      canvas.current.width = Math.max(1, Math.round(image.width * scale));
      canvas.current.height = Math.max(1, Math.round(image.height * scale));
      context.imageSmoothingEnabled = false;
      context.drawImage(
        image,
        0,
        0,
        canvas.current.width,
        canvas.current.height,
      );
      if (showMask) {
        const pixels = context.getImageData(
          0,
          0,
          canvas.current.width,
          canvas.current.height,
        );
        for (let i = 0; i < pixels.data.length; i += 4) {
          const [r, g, b] = [
            pixels.data[i],
            pixels.data[i + 1],
            pixels.data[i + 2],
          ];
          if (g - r > 10 && g - b > 10) {
            pixels.data[i] = 46;
            pixels.data[i + 1] = 170;
            pixels.data[i + 2] = 90;
          } else {
            const gray = ((r + g + b) / 3) * 0.55 + 70;
            pixels.data[i] = gray;
            pixels.data[i + 1] = gray;
            pixels.data[i + 2] = gray;
          }
        }
        context.putImageData(pixels, 0, 0);
      }
      setError(null);
    };
    image.onerror = () => {
      if (active) setError("Could not display the processed image.");
    };
    image.src = url;
    return () => {
      active = false;
      URL.revokeObjectURL(url);
    };
  }, [file, showMask]);
  const scaleTarget = widthMeters === undefined ? 0 : widthMeters / 4;
  const scaleMagnitude =
    scaleTarget > 0 ? 10 ** Math.floor(Math.log10(scaleTarget)) : 1;
  const scaleMeters = [1, 2, 5, 10].reduce(
    (best, value) =>
      Math.abs(value * scaleMagnitude - scaleTarget) <
      Math.abs(best - scaleTarget)
        ? value * scaleMagnitude
        : best,
    scaleMagnitude,
  );
  return (
    <div
      className={`wb-plan${widthMeters !== undefined ? " wb-plan--single" : ""}`}
    >
      <div className="wb-plan-title">
        <span
          className={`wb-plan-swatch ${label === "Proposed" ? "wb-plan-swatch--proposed" : "wb-plan-swatch--existing"}`}
          aria-hidden="true"
        />
        <strong>{label}</strong>
        <span className="wb-plan-share">
          Greenspace {metrics.PLAND.toFixed(1)}%
        </span>
      </div>
      <div className="wb-plan-canvas">
        <canvas
          ref={canvas}
          role="img"
          aria-label={`${label} processed image${showMask ? ", sampled green cover highlighted" : ""}`}
        />
        {widthMeters !== undefined && (
          <div className="wb-plan-scale">
            <i style={{ width: `${(scaleMeters / widthMeters) * 100}%` }} />
            <span>
              {scaleMeters >= 1000
                ? `${scaleMeters / 1000} km`
                : `${scaleMeters} m`}
            </span>
          </div>
        )}
      </div>
      {error && <p role="alert">{error}</p>}
      <div className="wb-metrics">
        {METRICS.map(({ key, label: name, unit }) => (
          <div key={key}>
            <span>{name}</span>
            <strong>
              {metrics[key].toFixed(1)} <small>{unit}</small>
            </strong>
          </div>
        ))}
      </div>
    </div>
  );
}

function App() {
  const navigate = useNavigate();
  const [mode, setMode] = useState<Mode>("compare");
  const [selected, setSelected] = useState<Outcome[]>(["CHD"]);
  const [latitude, setLatitude] = useState("40.7190");
  const [longitude, setLongitude] = useState("-73.9908");
  const [length, setLength] = useState("800");
  const [width, setWidth] = useState("800");
  const [before, setBefore] = useState<File | null>(null);
  const [after, setAfter] = useState<File | null>(null);
  const [single, setSingle] = useState<File | null>(null);
  const [run, setRun] = useState<Run | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [showMask, setShowMask] = useState(true);
  const [showFeedback, setShowFeedback] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [tutorial, setTutorial] = useState(() => {
    if (import.meta.env.MODE === "desktop") {
      return { showOnLaunch: true, open: false };
    }
    const showOnLaunch = getTutorialOnLaunch();
    return { showOnLaunch, open: showOnLaunch };
  });
  const [settingsReady, setSettingsReady] = useState(
    import.meta.env.MODE !== "desktop",
  );
  const [settingsError, setSettingsError] = useState<string | null>(null);
  const [copyStatus, setCopyStatus] = useState("");
  const [costs, setCosts] = useState(INITIAL_COSTS);
  const [editingCost, setEditingCost] = useState<Outcome | null>(null);

  useEffect(() => {
    if (import.meta.env.MODE !== "desktop") return;
    let active = true;
    loadTutorialOnLaunch()
      .then((showOnLaunch) => {
        if (!active) return;
        setTutorial({ showOnLaunch, open: showOnLaunch });
        setSettingsReady(true);
      })
      .catch((err: unknown) => {
        if (!active) return;
        setSettingsError(
          err instanceof Error
            ? `Could not load application settings: ${err.message}`
            : "Could not load application settings.",
        );
        setTutorial({ showOnLaunch: true, open: true });
        setSettingsReady(true);
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    let active = true;
    Promise.all([
      urlToFile(beforeUrl, "before.jpeg"),
      urlToFile(afterUrl, "after.jpeg"),
    ])
      .then(([a, b]) => {
        if (active) {
          setBefore((current) => current ?? a);
          setAfter((current) => current ?? b);
          setSingle((current) => current ?? b);
        }
      })
      .catch((err: unknown) => {
        if (active)
          setError(
            err instanceof Error
              ? err.message
              : "Could not load the sample images.",
          );
      });
    return () => {
      active = false;
    };
  }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setRun(null);
    setError(null);
    const lat = Number(latitude),
      lon = Number(longitude),
      l = Number(length),
      w = Number(width);
    if (!latitude.trim() || !Number.isFinite(lat) || lat < -90 || lat > 90)
      return setError("Enter a latitude between -90 and 90.");
    if (!longitude.trim() || !Number.isFinite(lon) || lon < -180 || lon > 180)
      return setError("Enter a longitude between -180 and 180.");
    if (
      !Number.isFinite(l) ||
      !Number.isFinite(w) ||
      l < 1 ||
      w < 1 ||
      l > 16384 ||
      w > 16384
    )
      return setError(
        "Length and width must each be between 1 and 16,384 meters.",
      );
    const h = Math.round(l),
      x = Math.round(w);
    if (h * x > 64_000_000)
      return setError("The resized image must not exceed 64 million pixels.");
    if (!selected.length)
      return setError("Select at least one health outcome.");
    const input = mode === "compare" ? [before, after] : [single];
    if (input.some((image) => !image))
      return setError("Select all required images.");
    setLoading(true);
    try {
      const images: File[] = [];
      for (const image of input) {
        if (!image) throw new Error("Select all required images.");
        images.push(await resizeImage(image, x, h));
      }
      const rows: Row[] = [];
      for (const outcome of selected) {
        const predictions: Prediction[] = [];
        for (const image of images) {
          const response: unknown = await predict({
            healthOutcome: outcome,
            longitude: lon,
            latitude: lat,
            image,
          });
          if (!isPrediction(response))
            throw new Error(
              `The API returned an invalid response for ${OUTCOMES[outcome]}.`,
            );
          predictions.push(response);
        }
        rows.push({ outcome, before: predictions[0], after: predictions[1] });
      }
      setRun({ mode, rows, images, width: x });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Prediction failed.");
    } finally {
      setLoading(false);
    }
  }

  const warnings = run
    ? [
        ...new Set(
          run.rows.flatMap((row) => [
            ...row.before.warnings,
            ...(row.after?.warnings ?? []),
          ]),
        ),
      ]
    : [];
  const impactRows =
    run?.mode === "compare"
      ? run.rows.map((row) => {
          if (!row.after)
            throw new Error("Comparison is missing a proposed prediction.");
          return calculateImpact(
            row.before.prediction,
            row.after.prediction,
            parseCost(costs[row.outcome]),
          );
        })
      : [];
  const impactTotal = totalImpact(impactRows);
  const burdenRows =
    run?.mode === "single"
      ? run.rows.map((row) =>
          calculateBurden(row.before.prediction, parseCost(costs[row.outcome])),
        )
      : [];
  const burdenTotal = totalBurden(burdenRows);
  const leadingSavings = impactRows.reduce<{
    index: number;
    savings: number;
  } | null>(
    (best, row, index) =>
      row.savings !== null &&
      row.savings > 0 &&
      (best === null || row.savings > best.savings)
        ? { index, savings: row.savings }
        : best,
    null,
  );
  const maxSavings = impactRows.reduce(
    (max, row) =>
      row.savings === null ? max : Math.max(max, Math.abs(row.savings)),
    0,
  );
  const maxAnnualCost = burdenRows.reduce(
    (max, row) =>
      row.annualCost === null ? max : Math.max(max, Math.abs(row.annualCost)),
    0,
  );
  const tenYearTotal = tenYearSavings(impactTotal.savings);
  const area = (Number(length) * Number(width)) / 10000;
  const costInput = (outcome: Outcome) => (
    <input
      className="wb-cost-input"
      type="text"
      inputMode="decimal"
      value={
        editingCost === outcome
          ? unformatCost(costs[outcome])
          : formatCost(costs[outcome])
      }
      aria-label={`Annual cost per person, ${OUTCOMES[outcome]}`}
      aria-invalid={parseCost(costs[outcome]) === null}
      onFocus={() => setEditingCost(outcome)}
      onBlur={() => setEditingCost(null)}
      onChange={(event) => {
        const value = event.target.value;
        setCosts((current) => ({ ...current, [outcome]: value }));
      }}
    />
  );
  return (
    <div className="workbench">
      <header className="wb-header">
        <button className="wb-brand" onClick={() => navigate("/")}>
          <b>HEAL</b>
          <span>Health Effect Assessment of Landscape</span>
        </button>
        <nav aria-label="Workbench navigation">
          <button
            type="button"
            disabled={!settingsReady}
            onClick={() => setSettingsOpen(true)}
          >
            Settings
          </button>
          <button onClick={() => setShowFeedback(true)}>Feedback</button>
          <a href="#cite">Cite HEAL</a>
        </nav>
      </header>
      <SettingsModal
        open={settingsOpen}
        showTutorialOnLaunch={tutorial.showOnLaunch}
        error={settingsError}
        onTutorialOnLaunchChange={async (enabled) => {
          try {
            await saveTutorialOnLaunch(enabled);
            setTutorial((current) => ({
              ...current,
              showOnLaunch: enabled,
            }));
            setSettingsError(null);
          } catch (err) {
            setSettingsError(
              err instanceof Error
                ? `Could not save application settings: ${err.message}`
                : "Could not save application settings.",
            );
          }
        }}
        onStartTutorial={() => {
          setSettingsOpen(false);
          setTutorial((current) => ({ ...current, open: true }));
        }}
        onClose={() => setSettingsOpen(false)}
      />
      <FeedbackModal
        open={showFeedback}
        onClose={() => setShowFeedback(false)}
      />
      <Tutorial
        steps={STEPS}
        open={tutorial.open}
        onClose={() => setTutorial((current) => ({ ...current, open: false }))}
      />
      <div className="wb-shell">
        <div className="wb-tool">
          <div className="wb-column-label">Tool · inputs</div>
          <form
            className="wb-card"
            onSubmit={submit}
            onChange={() => {
              setRun(null);
              setError(null);
            }}
          >
            <fieldset disabled={loading}>
              <section className="wb-step" data-tut="mode">
                <div className="wb-step-title">
                  <span>1</span>
                  <h2>Plans</h2>
                  <small>JPG · PNG · WEBP</small>
                </div>
                <div
                  className="wb-segment"
                  role="group"
                  aria-label="Comparison mode"
                >
                  <button
                    type="button"
                    aria-pressed={mode === "compare"}
                    onClick={() => {
                      setMode("compare");
                      setRun(null);
                    }}
                  >
                    Compare two plans
                  </button>
                  <button
                    type="button"
                    aria-pressed={mode === "single"}
                    onClick={() => {
                      setMode("single");
                      setRun(null);
                    }}
                  >
                    Single plan
                  </button>
                </div>
                <div
                  className={`wb-uploads${mode === "single" ? " wb-uploads--single" : ""}`}
                  data-tut="imagery"
                >
                  {mode === "compare" ? (
                    <>
                      <ImageInput
                        id="before"
                        label="Existing"
                        file={before}
                        onChange={setBefore}
                      />
                      <ImageInput
                        id="after"
                        label="Proposed"
                        file={after}
                        onChange={setAfter}
                      />
                    </>
                  ) : (
                    <ImageInput
                      id="single"
                      label="Plan"
                      file={single}
                      onChange={setSingle}
                    />
                  )}
                </div>
              </section>
              <section className="wb-step" data-tut="location">
                <div className="wb-step-title">
                  <span>2</span>
                  <h2>Site</h2>
                  <small>
                    {Number.isFinite(area) && area > 0
                      ? `${area.toFixed(1)} ha`
                      : "—"}
                  </small>
                </div>
                <div className="wb-fields">
                  <label>
                    Latitude
                    <input
                      type="number"
                      step="any"
                      value={latitude}
                      onChange={(e) => setLatitude(e.target.value)}
                    />
                  </label>
                  <label>
                    Longitude
                    <input
                      type="number"
                      step="any"
                      value={longitude}
                      onChange={(e) => setLongitude(e.target.value)}
                    />
                  </label>
                  <label>
                    Length (m)
                    <input
                      type="number"
                      min="1"
                      max="16384"
                      step="any"
                      value={length}
                      onChange={(e) => setLength(e.target.value)}
                    />
                  </label>
                  <label>
                    Width (m)
                    <input
                      type="number"
                      min="1"
                      max="16384"
                      step="any"
                      value={width}
                      onChange={(e) => setWidth(e.target.value)}
                    />
                  </label>
                </div>
                <p className="wb-help">
                  Length is vertical; width is horizontal. Images are resized to
                  one pixel per meter.
                </p>
              </section>
              <section className="wb-step" data-tut="healthOutcome">
                <div className="wb-step-title">
                  <span>3</span>
                  <h2>Health outcomes</h2>
                  <small>{selected.length} selected</small>
                </div>
                <div className="wb-checks">
                  {(Object.keys(OUTCOMES) as Outcome[]).map((outcome) => (
                    <label key={outcome}>
                      <input
                        type="checkbox"
                        checked={selected.includes(outcome)}
                        onChange={(e) => {
                          const checked = e.target.checked;
                          setSelected((current) =>
                            checked
                              ? [...current, outcome]
                              : current.filter((item) => item !== outcome),
                          );
                        }}
                      />
                      {OUTCOMES[outcome]}
                    </label>
                  ))}
                </div>
              </section>
              <div className="wb-form-foot">
                <button className="wb-primary" type="submit" data-tut="submit">
                  {loading ? "Running prediction…" : "Run prediction →"}
                </button>
                <small>
                  Random forest + spatial Gaussian process (Wang et al., 2024)
                </small>
              </div>
            </fieldset>
          </form>
          {error && (
            <div className="wb-alert wb-error" role="alert">
              {error}
            </div>
          )}
          {loading && (
            <div className="wb-alert" role="status">
              Analyzing plans and health outcomes. This may take a few minutes.
            </div>
          )}
          <section className="wb-card">
            <div className="wb-card-heading">
              <div>
                <h2>Greenspace extraction</h2>
                <p>Measured from the processed image used by the model</p>
              </div>
              <label>
                <input
                  type="checkbox"
                  checked={showMask}
                  onChange={(e) => setShowMask(e.target.checked)}
                />{" "}
                Show green cover
              </label>
            </div>
            {run ? (
              <>
                <p className="wb-help wb-preview-note">
                  The overlay is a sampled preview. Metrics are computed from
                  the full-resolution image using the model's green-pixel rule.
                </p>
                <div className="wb-plans">
                  <PlanPreview
                    file={run.images[0]}
                    label={run.mode === "compare" ? "Existing" : "Plan"}
                    metrics={run.rows[0].before.landscape_metrics}
                    showMask={showMask}
                    widthMeters={run.mode === "single" ? run.width : undefined}
                  />
                  {run.mode === "compare" && run.rows[0].after && (
                    <PlanPreview
                      file={run.images[1]}
                      label="Proposed"
                      metrics={run.rows[0].after.landscape_metrics}
                      showMask={showMask}
                    />
                  )}
                </div>
              </>
            ) : (
              <p className="wb-empty">
                Run a prediction to see the processed plans and landscape
                metrics.
              </p>
            )}
          </section>
        </div>
        <main className="wb-output">
          <div className="wb-column-label">Model output</div>
          {warnings.length > 0 && (
            <div className="wb-alert" role="status">
              <strong>Model limitations</strong>
              <ul>
                {warnings.map((warning) => (
                  <li key={warning}>{warning}</li>
                ))}
              </ul>
            </div>
          )}
          <section className="wb-card">
            <div className="wb-card-heading">
              <div>
                <h1>
                  {mode === "single"
                    ? "Predicted health burden"
                    : "Health impact and annual savings"}
                </h1>
                <p>
                  {run?.mode === "compare"
                    ? `Proposed vs existing · per year · illustrative community of ${COMMUNITY_POPULATION.toLocaleString()} residents`
                    : run?.mode === "single"
                      ? `Single plan · per year · illustrative community of ${COMMUNITY_POPULATION.toLocaleString()} residents`
                      : "Model estimates for the selected outcomes"}
                </p>
              </div>
            </div>
            {run ? (
              <>
                {run.mode === "compare" && (
                  <>
                    <div className="wb-impact-headlines">
                      <div className="wb-impact-money">
                        <span>HEALTHCARE COSTS AVOIDED PER YEAR</span>
                        <strong>
                          {impactTotal.savings === null
                            ? "Unavailable"
                            : dollars.format(impactTotal.savings)}
                        </strong>
                        <small>
                          {tenYearTotal === null
                            ? "Unavailable"
                            : dollars.format(tenYearTotal)}{" "}
                          over 10 years, undiscounted (assuming constant,
                          unrounded annual savings)
                        </small>
                      </div>
                      <div>
                        <span>FEWER CASES IN THE COMMUNITY</span>
                        <strong>
                          {residents.format(impactTotal.fewerResidents)}
                        </strong>
                        <small>residents living with a counted condition</small>
                      </div>
                    </div>
                    <p className="wb-impact-story">
                      If the proposed plan is built, the model comparison
                      estimates{" "}
                      <strong>
                        {residents.format(Math.abs(impactTotal.fewerResidents))}{" "}
                        {impactTotal.fewerResidents < 0 ? "more" : "fewer"}{" "}
                        counted cases
                      </strong>{" "}
                      in an illustrative community of{" "}
                      <strong>
                        {COMMUNITY_POPULATION.toLocaleString()} residents
                      </strong>
                      . At the entered annual costs, this corresponds to{" "}
                      {impactTotal.savings === null ? (
                        "an unavailable cost estimate until all costs are valid"
                      ) : (
                        <strong>
                          {dollars.format(Math.abs(impactTotal.savings))}{" "}
                          {impactTotal.savings < 0 ? "more" : "less"} in
                          healthcare spending per year
                        </strong>
                      )}
                      {impactTotal.savings !== null &&
                        impactTotal.savings > 0 &&
                        leadingSavings !== null && (
                          <>
                            , with the largest individual savings from{" "}
                            {OUTCOMES[
                              run.rows[leadingSavings.index].outcome
                            ].toLowerCase()}{" "}
                            ({dollars.format(leadingSavings.savings)})
                          </>
                        )}
                      . These are differences in prevalence summed across
                      outcomes, not unique people or proven effects of the plan.
                    </p>
                  </>
                )}
                {run.mode === "single" && (
                  <>
                    <div className="wb-impact-headlines">
                      <div className="wb-impact-money">
                        <span>ANNUAL HEALTHCARE COST OF THESE CONDITIONS</span>
                        <strong>
                          {burdenTotal.annualCost === null
                            ? "Unavailable"
                            : dollars.format(burdenTotal.annualCost)}
                        </strong>
                        <small>Add a proposed plan to see savings</small>
                      </div>
                      <div>
                        <span>RESIDENTS AFFECTED</span>
                        <strong>
                          {residents.format(burdenTotal.affectedResidents)}
                        </strong>
                        <small>sum across counted conditions</small>
                      </div>
                    </div>
                    <p className="wb-impact-story">
                      For a single plan, HEAL reports estimated prevalence for
                      each selected outcome. Switch to{" "}
                      <strong>Compare two plans</strong> to estimate differences
                      associated with a design change.
                    </p>
                  </>
                )}
                <div className="wb-table-wrap">
                  <table>
                    <thead>
                      <tr>
                        <th>Outcome</th>
                        <th>
                          {run.mode === "compare"
                            ? "Existing"
                            : "Predicted prevalence"}
                        </th>
                        {run.mode === "compare" && (
                          <>
                            <th>Proposed</th>
                            <th>Change (points)</th>
                            <th>Fewer residents/YR</th>
                            <th>Cost per person/YR</th>
                            <th>Savings/YR</th>
                          </>
                        )}
                        {run.mode === "single" && (
                          <>
                            <th aria-hidden="true"></th>
                            <th aria-hidden="true"></th>
                            <th>Residents affected</th>
                            <th>Cost per person/YR</th>
                            <th>Annual cost</th>
                          </>
                        )}
                      </tr>
                    </thead>
                    <tbody>
                      {run.rows.map(
                        ({ outcome, before: first, after: second }, index) => (
                          <tr key={outcome}>
                            <th scope="row">
                              {OUTCOMES[outcome]}
                              <small className="wb-outcome-description">
                                {OUTCOME_DESCRIPTIONS[outcome]}
                              </small>
                            </th>
                            <td>{first.prediction.toFixed(2)}%</td>
                            {run.mode === "compare" &&
                              second &&
                              (() => {
                                const impact = impactRows[index];
                                const direction = changeDirection(
                                  impact.change,
                                );
                                return (
                                  <>
                                    <td>{second.prediction.toFixed(2)}%</td>
                                    <td
                                      className={`wb-change wb-change--${direction}`}
                                    >
                                      {direction !== "flat" && (
                                        <span aria-hidden="true">
                                          {direction === "down" ? "▼ " : "▲ "}
                                        </span>
                                      )}
                                      {displayChange(impact.change)}
                                    </td>
                                    <td>
                                      {residents.format(impact.fewerResidents)}
                                    </td>
                                    <td>{costInput(outcome)}</td>
                                    <td>
                                      {impact.savings === null ? (
                                        "Unavailable"
                                      ) : (
                                        <div
                                          className={`wb-savings ${impact.savings > 0 ? "wb-savings--positive" : "wb-savings--nonpositive"}`}
                                        >
                                          <span
                                            className="wb-savings-track"
                                            aria-hidden="true"
                                          >
                                            <span
                                              className="wb-savings-bar"
                                              style={{
                                                width: `${savingsBarPercent(impact.savings, maxSavings)}%`,
                                              }}
                                            />
                                          </span>
                                          <span>
                                            {dollars.format(impact.savings)}
                                          </span>
                                        </div>
                                      )}
                                    </td>
                                  </>
                                );
                              })()}
                            {run.mode === "single" && (
                              <>
                                <td aria-hidden="true"></td>
                                <td aria-hidden="true"></td>
                                <td>
                                  {residents.format(
                                    burdenRows[index].affectedResidents,
                                  )}
                                </td>
                                <td>{costInput(outcome)}</td>
                                <td>
                                  {burdenRows[index].annualCost === null ? (
                                    "Unavailable"
                                  ) : (
                                    <div className="wb-savings wb-annual-cost">
                                      <span
                                        className="wb-savings-track"
                                        aria-hidden="true"
                                      >
                                        <span
                                          className="wb-savings-bar"
                                          style={{
                                            width: `${savingsBarPercent(burdenRows[index].annualCost, maxAnnualCost)}%`,
                                          }}
                                        />
                                      </span>
                                      <span>
                                        {dollars.format(
                                          burdenRows[index].annualCost,
                                        )}
                                      </span>
                                    </div>
                                  )}
                                </td>
                              </>
                            )}
                          </tr>
                        ),
                      )}
                    </tbody>
                    <tfoot>
                      <tr>
                        <th scope="row">Total</th>
                        <td></td>
                        <td></td>
                        <td></td>
                        <td>
                          {residents.format(
                            run.mode === "compare"
                              ? impactTotal.fewerResidents
                              : burdenTotal.affectedResidents,
                          )}
                        </td>
                        <td></td>
                        <td>
                          {run.mode === "compare" ? (
                            impactTotal.savings === null ? (
                              "Unavailable"
                            ) : (
                              <span
                                className={
                                  impactTotal.savings > 0
                                    ? "wb-savings--positive"
                                    : "wb-savings--nonpositive"
                                }
                              >
                                {dollars.format(impactTotal.savings)}
                              </span>
                            )
                          ) : burdenTotal.annualCost === null ? (
                            "Unavailable"
                          ) : (
                            dollars.format(burdenTotal.annualCost)
                          )}
                        </td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
                {
                  <>
                    <div className="wb-table-actions">
                      <button
                        type="button"
                        onClick={() => setCosts(INITIAL_COSTS)}
                      >
                        Reset costs to defaults
                      </button>
                    </div>
                    <p className="wb-savings-note">
                      {run.mode === "compare"
                        ? "Bars show each amount's magnitude relative to the largest savings or cost increase."
                        : "Bars show annual cost relative to the largest annual cost."}
                    </p>
                    {(run.mode === "compare"
                      ? impactTotal.savings === null
                      : burdenTotal.annualCost === null) && (
                      <p className="wb-impact-error" role="alert">
                        Enter a non-negative cost for each outcome that produces
                        a finite{" "}
                        {run.mode === "compare" ? "savings" : "annual cost"}{" "}
                        estimate.
                      </p>
                    )}
                    {run.mode === "compare" ? (
                      <p className="wb-disclaimer">
                        Fewer residents = (existing prevalence − proposed
                        prevalence) × {COMMUNITY_POPULATION.toLocaleString()} /
                        100. Savings multiply that difference by the entered
                        annual cost per person. Negative figures indicate more
                        cases or higher costs. These are illustrative estimates
                        of differences in prevalence, not new cases per year or
                        proven savings. Totals sum outcomes, not unique people;
                        conditions can overlap and physical inactivity is a risk
                        factor, so costs may be double-counted. Default costs
                        come from different years and use different cost
                        measures; they are not inflation-adjusted.
                      </p>
                    ) : (
                      <p className="wb-disclaimer">
                        Residents affected = predicted prevalence ×{" "}
                        {COMMUNITY_POPULATION.toLocaleString()} / 100. Annual
                        cost multiplies that estimate by the entered annual cost
                        per person. Totals sum outcomes, not unique people;
                        conditions can overlap and physical inactivity is a risk
                        factor, so costs may be double-counted. Default costs
                        come from different years and use different cost
                        measures; they are not inflation-adjusted. These are
                        illustrative estimates, not measured community costs.
                      </p>
                    )}
                    <details className="wb-cost-sources">
                      <summary>Default annual cost sources</summary>
                      <ul>
                        {run.rows.map(({ outcome }) => (
                          <li key={outcome}>
                            <strong>{OUTCOMES[outcome]}:</strong>{" "}
                            {dollars.format(Number(COSTS[outcome].amount))} (
                            {COSTS[outcome].year} dollars),{" "}
                            <a
                              href={COSTS[outcome].url}
                              target="_blank"
                              rel="noopener noreferrer"
                            >
                              {COSTS[outcome].source}
                            </a>
                            .
                          </li>
                        ))}
                      </ul>
                    </details>
                  </>
                }
                <p className="wb-disclaimer">
                  Predictions are uncertain and reflect associations across
                  census tracts; they do not establish that changing a site will
                  cause a health outcome. They are not clinical diagnoses.
                </p>
                <div className="wb-results-actions">
                  <a href="#scorecard">
                    View{" "}
                    {run.mode === "compare" ? "existing and proposed " : ""}
                    greenspace form scorecard ↓
                  </a>
                </div>
              </>
            ) : (
              <p className="wb-empty">
                Select your plans, site and outcomes, then run a prediction. No
                example results are shown as model output.
              </p>
            )}
          </section>
          {run ? (
            <Scorecard
              before={run.rows[0].before.landscape_metrics}
              after={run.rows[0].after?.landscape_metrics}
            />
          ) : (
            <section className="wb-card">
              <div className="wb-card-heading">
                <div>
                  <h2>Greenspace form scorecard</h2>
                  <p>
                    Six morphology metrics, ranked weakest first, with design
                    moves to improve each
                  </p>
                </div>
              </div>
              <p className="wb-empty">
                Run a prediction to see the scorecard and design guidance.
              </p>
            </section>
          )}
          <section className="wb-card" id="cite">
            <div className="wb-card-heading">
              <div>
                <h2>About the model</h2>
                <p>Please cite this paper when you use HEAL results</p>
              </div>
            </div>
            <div className="wb-citation">
              <blockquote>{CITATION}</blockquote>
              <div>
                <a
                  href="https://doi.org/10.1016/j.landurbplan.2023.104990"
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  Read the paper ↗
                </a>
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(CITATION);
                      setCopyStatus("Citation copied.");
                    } catch {
                      setCopyStatus(
                        "Could not copy the citation; please select the text above.",
                      );
                    }
                  }}
                >
                  Copy citation
                </button>
                <span role="status">{copyStatus}</span>
              </div>
              <p>
                HEAL predicts reliably for neighborhood-scale sites of about
                50–3,000 ha, with 50–30,000 residents and 5–75% greenspace. It
                was trained on urban census tracts in Los Angeles, New York
                City, San Antonio, Seattle and Miami. Patent pending, U.S.
                Patent Application No. 18/400,061 (“Assessing Health Effects of
                Landscape Designs”). Inquiries to Utah State University
                Technology Transfer Services (techtransfer@usu.edu).
              </p>
            </div>
          </section>
        </main>
      </div>
    </div>
  );
}

export default App;
