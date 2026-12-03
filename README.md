# HEAL Tool

_Transforming urban greenspace data into insights that help predict and improve community health outcomes._

Welcome to the HEAL project! This repository contains the code and resources for analyzing urban greenspace data and its impact on community health. Please refer to the following sections for guidance.

# Table of Contents

- [Getting Started](#getting-started)
- [Contributing](#contributing)
- [Setup](#setup)
- [Local Development](#local-development)
- [Docker Development](#docker-development)
- [Architecture](#architecture)
- [Research](#research)

# Getting Started

To access the HEAL Tool, visit the [HEAL Tool website](https://healstrata.com) and refer to the subsections below.

## Using the workbench

Choose **Compare two plans** to compare existing and proposed top-down images of
the same site, or **Single plan** to estimate prevalence for one image. Sample
images and site coordinates are provided for exploration; replace them with
your own inputs for an actual analysis. Enter the site's latitude, longitude,
vertical length and horizontal width in meters, and select one or more health
outcomes. The workbench resamples each image to one pixel per meter before
sending it to the prediction API.

Run the prediction to see estimated prevalence and any warnings about the
model's training range or geographic coverage. The landscape
panel displays the metrics computed from each full-resolution processed image.
Its green-cover overlay is a sampled preview using the model's classification
rule; the displayed metrics are calculated by the API, not from the preview.
The API also returns these values in `landscape_metrics` alongside each
prediction.

The results are uncertain and describe associations across census tracts, not
the causal effect of building a plan or an individual diagnosis. The API also
returns prediction intervals for individual estimates. The greenspace form
scorecard compares six measured metrics with rounded means and
standard deviations from the 4,080-tract reference dataset. Its scores assume a
normal distribution and use the prototype's preferred direction for each
metric; they are not empirical percentiles or validated rankings of health or
interventions. Use the suggested design moves as prompts for site-specific
judgment.

For comparison plans, the workbench estimates differences in cases for an
illustrative community of 1,000 residents and multiplies them by editable
annual costs per person. The cost sources are listed in the results. Default
costs come from different years and use different cost measures; they are not
inflation-adjusted. The undiscounted 10-year estimate assumes the annual amount
remains constant. Totals sum across outcomes, which may overlap, including
physical inactivity as a risk factor. They can double-count people and costs.
These estimates are not new annual cases or demonstrated causal savings.
For a single plan, the same illustrative population and editable costs are used
to estimate residents affected and annual costs from predicted prevalence; these
are not measured community costs. The same overlap and cost-source limitations
apply.

## Feedback

We welcome any and all kinds of feedback! Please reach out to us using the **feedback** button or by directly visiting this [form](https://docs.google.com/forms/d/e/1FAIpQLSciTQPKkc485AlSWaZe0KEaLyjRSa4VX3PxEcYzYeoxAYZdrg/viewform).

<img src="assets/feedback.png" alt="Feedback" width="500">

# Contributing

This project is ongoing! To contribute, please follow the steps below:

1. Create an issue to discuss your proposed changes or additions.
2. Create a feature branch off of `dev` for your changes.
3. Follow the **Local Development Setup** instructions.
4. Thoroughly test your changes to ensure they meet the project's coding standards.
5. Submit a pull request into `dev` for review.
6. Once merged and tested, delete your feature branch and schedule a merge from `dev` into `main` for deployment.

# Setup

1. Clone the repository to your local machine.

   ```bash
   git clone git@github.com:greenscape-tech/greenscape-legacy.git
   cd greenscape-legacy
   ```

2. Create a `.Renviron` file from the `.Renviron.example` in the `api` directory.

   ```bash
   cp api/.Renviron.example api/.Renviron
   ```

3. After gaining access to **Hugging Face**, generate your own token and add it to the `.Renviron` file. You can generate a token by visiting [Hugging Face](https://huggingface.co/settings/tokens). Fill in the rest of the data as needed.

# Local Development

1. Create a `.env` file from the `.env.example` in the `web` directory and fill in the necessary data.

   ```bash
   cp web/.env.example web/.env
   ```

2. Install **R** and **RStudio** if you haven't already. You can follow the official installation guides for [R](https://cran.r-project.org/) and [RStudio](https://www.rstudio.com/products/rstudio/download/).

3. Install the following system dependencies:
   - **Ubuntu/Debian**:

     ```bash
     sudo apt update && sudo apt install -y \
     libsodium-dev \
     libcurl4-openssl-dev \
     libgdal-dev \
     libproj-dev \
     libgeos-dev \
     libudunits2-dev \
     zlib1g-dev \
     tcl-dev \
     tk-dev \
     libmagick++-dev
     ```

   - **Windows**:

     In R, reference the CRAN repo to allow installation of required **R** packages:

     ```terminal
     options(repos = c(CRAN = "https://cloud.r-project.org"))
     ```

4. Install the required **R** packages.

   ```R
   install.packages(c("readxl", "randomForest", "fields", "MLmetrics", "geoR", "raster", "magick", "landscapemetrics", "sp", "spatstat", "curl", "plumber"))
   ```

   > **WARNING**: Installing these packages may take a while. Please be patient and ensure you have a stable internet connection.

5. Install **Node.js** and **npm** if you haven't already. You can follow the official installation guide for [Node.js](https://nodejs.org/en/download/).

6. Install the required **Node.js** packages in the `web` directory.

   ```bash
   npm install
   ```

7. Start the **Node.js** web server (again in the `web` directory).

   ```bash
   npm run dev
   ```

8. Start the **R** API server in a separate terminal.

   ```bash
   Rscript api/start_api.R
   ```

# Docker Development

1.  Install **Docker** and **Docker Compose** if you haven't already. You can follow the official installation guides for [Docker](https://docs.docker.com/get-docker/) and [Docker Compose](https://docs.docker.com/compose/install/).

2.  Build the Docker images.

    ```bash
    docker compose build
    ```

    > **WARNING**: Building this image may take a while. Please be patient and ensure you have a stable internet connection.

3.  Start the Docker containers.

    ```bash
    docker compose up
    ```

# Desktop App

The desktop app runs the same API and UI offline inside a native window (PyWebView). The installer bundles the models, so no network is needed at runtime. Requires Python 3.13+, [uv](https://docs.astral.sh/uv/) and Node.

```bash
cd web && npm ci && npm run build:desktop            # UI -> web/dist
cd ../api
uv sync --group desktop --no-group training
HF_TOKEN=... uv run python desktop/fetch_models.py   # models -> api/models
uv run python desktop/app.py                         # run from source
uv run pyinstaller desktop/heal_tool.spec            # package (build on each target OS)
```

Logs are written to the per-user log directory (`%LOCALAPPDATA%\HEALTool\Logs` on Windows, `~/Library/Logs/HEALTool` on macOS) when running without a console.
The startup screen shows model-loading progress and reports initialization errors;
the prediction service is ready when the main workspace opens.

## Local build (Windows)

Install Node, [uv](https://docs.astral.sh/uv/) and [Inno Setup 7](https://jrsoftware.org/isdl.php) (version 6 also works), then run from the repo root:

```powershell
.\build-desktop.ps1 -Version 0.1.0
```

It builds the UI, packages the app, smoke-tests it, and writes `HEALTool-Setup-<version>.exe`, `HEALTool-<version>-windows-portable.zip` and `checksums.txt` to `api\dist`. Models come from `api\models`; if that folder is missing the script downloads them (set `HF_TOKEN`), and `-FetchModels` forces a fresh download. Use `-SkipSmokeTest` to skip the headless start-up check.

## Releases (GitHub Actions, optional)

Pushing a tag such as `v0.1.0` runs [desktop-release.yml](.github/workflows/desktop-release.yml), which builds on Windows, smoke-tests the packaged app, and publishes a GitHub Release with:

- `HEALTool-Setup-<version>.exe` (Windows installer, per-user, no admin rights needed)
- `HEALTool-<version>-windows-portable.zip`
- `checksums.txt` (SHA-256)

The workflow needs the `HF_TOKEN` repository secret to bundle the models. Once SignPath Foundation approves the project, set the repository variables `SIGNPATH_ENABLED=true` and `SIGNPATH_ORGANIZATION_ID` and the secret `SIGNPATH_API_TOKEN` to sign the Windows installer. Test builds can be started from the Actions tab (no release is published).

## Installing an unsigned build

Until the installer is signed, Windows shows "Windows protected your PC" on first launch. Click **More info**, then **Run anyway**. Only Windows builds are published.

# File Structure

```
greenscape-legacy/
├── .github/
│   └── GitHub Actions Workflows
├── api/
│   ├── models/
|   |   └── Trained ML Models
│   ├── scripts/
|   |   └── Training and Download Scripts
│   └── src/
|       └── Plumber API and Prediction Scripts
├── assets/
|   └── Images for README and Testing
└── web/
    └── src/
        └── React Frontend Code
```

# Server Architecture

```mermaid
flowchart TB
    CLIENT["Client"]
    HF["Hugging Face"]
    GHCR["GitHub Container Registry<br/>(GHCR)"]
    CF["Cloudflare"]

    INTERNET(("Internet"))

    CLIENT --> CF
    CF --> SERVER
    INTERNET --> HF
    INTERNET --> GHCR
    INTERNET --> SERVER
    SERVER --> INTERNET

    subgraph SERVER["SERVER"]
        direction TB

        subgraph COMPOSE["Docker Compose"]
            direction TB

            NGINX["Nginx<br/><br/>Reverse Proxy"]

            subgraph APPS["Application Containers"]
                direction LR

                subgraph VITE["Vite Container"]
                    REACT["React"]
                end

                subgraph PLUMBER["Plumber Container"]
                    R["R"]
                end
            end

            NGINX -->|"serves /web"| VITE
            NGINX -->|"proxies /api"| PLUMBER
        end
    end
```

# Research

## Health Effect Assessment of Landscape (HEAL)

The HEAL Legacy Tool is based on the **Health Effect Assessment of Landscape (HEAL)** technology, developed by Utah State University's Department of Landscape Architecture and Environmental Planning in cooperation with Texas A&M University College of Architecture.

HEAL is a unique technology that creates predictions of possible health outcomes related to urban greenspace design. Using high-resolution satellite imagery and remote sensing technologies, the model estimates the prevalence of:

- Poor Mental Health
- Coronary Heart Disease (CHD)
- Stroke
- Diabetes
- Chronic Obstructive Pulmonary Disease (COPD)
- Physical Inactivity

By analyzing greenspace characteristics such as verdancy, fragmentation, connectedness, aggregation, and shape, combined with social demographic and geographical factors, HEAL provides urban planners and policymakers with evidence-based insights to design healthier communities.

For more information about the research and technology transfer opportunities, visit:
[https://research.usu.edu/rii/tech-transfer/licensing-opportunities/technologies/health-effect-assessment-of-landscape](https://research.usu.edu/rii/tech-transfer/licensing-opportunities/technologies/health-effect-assessment-of-landscape)

**Related Publication:** [https://www.sciencedirect.com/science/article/pii/S0169204623003092](https://www.sciencedirect.com/science/article/pii/S0169204623003092)
