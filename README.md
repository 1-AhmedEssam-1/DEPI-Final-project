# CreditLens — AI-Powered Credit Risk Assessment

![Python](https://img.shields.io/badge/Python-3776AB?logo=python&logoColor=white)
![React](https://img.shields.io/badge/React-20232A?logo=react&logoColor=61DAFB)
![FastAPI](https://img.shields.io/badge/FastAPI-009688?logo=fastapi&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-4169E1?logo=postgresql&logoColor=white)
![Machine Learning](https://img.shields.io/badge/Machine%20Learning-059669)
![DEPI](https://img.shields.io/badge/DEPI-2026-1D4ED8)
![Status](https://img.shields.io/badge/Status-Completed-success)

**Smarter lending. Better decisions.**

CreditLens is an end-to-end machine learning platform designed to predict credit risk, analyze applicants' financial information, and support data-driven lending decisions through an interactive web application.

Developed as a graduation project for the **Digital Egypt Pioneers Initiative (DEPI) — AI & Data Science Track, 2026.**

## Project Overview

![CreditLens Project Roadmap](./assets/creditlens-roadmap.webp)

## Key Features

- AI-powered credit risk prediction.
- Integration of multiple historical financial data sources.
- Automated preprocessing and feature engineering.
- Ensemble learning using three gradient boosting models.
- Interactive dashboard and applicant assessment.
- Visual risk scores and assessment results.
- Assessment history and persistent data storage.

## Technology Stack

| Category | Technologies |
|---|---|
| Frontend | React |
| Backend | FastAPI |
| Database | PostgreSQL |
| Programming Language | Python |
| Machine Learning | LightGBM, XGBoost, CatBoost, Scikit-learn |
| Data Science | Jupyter Notebook |
| API Architecture | REST API |

## Dataset

The project uses the [Home Credit Default Risk](https://www.kaggle.com/competitions/home-credit-default-risk/data) dataset from Kaggle.

| Attribute | Value |
|---|---:|
| Total applications | 356,255 |
| Labeled training applications | 307,511 |
| Testing applications | 48,744 |
| Validation applications | 61,503 |
| Positive class ratio | 8.07% |
| Historical features | 405 |
| Initial model features | 660 |
| Final V2 model features | 537 |

### Data Sources

- Application Data
- Bureau
- Bureau Balance
- Previous Applications
- POS Cash Balance
- Installments Payments
- Credit Card Balance

## Machine Learning Pipeline

```mermaid
flowchart LR
    A[Data Collection] --> B[EDA]
    B --> C[Preprocessing]
    C --> D[Feature Engineering]
    D --> E[Model Training]
    E --> F[Optimization]
    F --> G[Evaluation]
    G --> H[Ensemble]
    H --> I[Web Application]
```

## Model Development

Five machine learning model families were evaluated across **35 recorded experiments**.

| Model | Average Precision | ROC-AUC |
|---|---:|---:|
| Logistic Regression | 0.27128 | 0.77654 |
| Random Forest | 0.24890 | 0.76070 |
| LightGBM | 0.29604 | 0.78849 |
| XGBoost | 0.29358 | 0.78887 |
| CatBoost | 0.28928 | 0.78702 |
| **Final Ensemble V2** | **0.29689** | **0.79057** |

### Optimization Techniques

- Class weighting
- Hyperparameter tuning
- Stratified 3-fold cross-validation
- Fold-safe preprocessing
- Average Precision-based model selection
- Out-of-fold threshold optimization
- Historical feature refinement
- Equal-weight ensemble blending

## Final Model

The selected model combines predictions from LightGBM V2, XGBoost V2, and CatBoost V2 using equal-weight blending.

```mermaid
flowchart LR
    A[V2 Dataset - 537 Features] --> B[LightGBM V2]
    A --> C[XGBoost V2]
    A --> D[CatBoost V2]
    B --> E[Equal-Weight Blending]
    C --> E
    D --> E
    E --> F[Credit Risk Score]
```

**Blending formula:**

```
Risk Score = (P_LightGBM + P_XGBoost + P_CatBoost) / 3
```

**Decision threshold:** `0.274384`

## Model Performance

Evaluated on 61,503 validation applicants.

| Metric | Result |
|---|---:|
| Average Precision | **0.29689** |
| ROC-AUC | **0.79057** |
| Accuracy | 85.47% |
| Precision | 27.26% |
| Recall | 47.96% |
| F1-Score | 34.76% |

Average Precision was selected as the primary evaluation metric due to the highly imbalanced target distribution.

### Confusion Matrix

| | Predicted Negative | Predicted Positive |
|---|---:|---:|
| Actual Negative | 50,185 | 6,353 |
| Actual Positive | 2,584 | 2,381 |

## System Architecture

```mermaid
flowchart LR
    U[Credit Risk Analyst] --> A[React Web Application]
    A <-->|REST API| B[FastAPI Backend]
    B <--> C[ML Inference Engine]
    B <--> D[(PostgreSQL)]
    C --> E[LightGBM]
    C --> F[XGBoost]
    C --> G[CatBoost]
    E --> H[Ensemble Blending]
    F --> H
    G --> H
    H --> I[Risk Assessment]
    I --> B
```

## Web Application

The CreditLens web application provides:

- **Dashboard:** Overview of applications and risk assessments.
- **Applicant Assessment:** Collection of applicant and financial information.
- **Risk Prediction:** Machine learning-powered credit risk scoring.
- **Assessment Results:** Visual presentation of prediction outcomes.
- **Application History:** Access to stored applicant and assessment records.

## Disclaimer

CreditLens is an educational machine learning project intended for credit risk decision support. It is not a production-ready lending system and should not be used as the sole basis for financial decisions.

## Acknowledgements

- Digital Egypt Pioneers Initiative (DEPI)
- Ministry of Communications and Information Technology (MCIT)
- Home Credit and Kaggle
- Project instructors, mentors, and contributors

---

**CreditLens © 2026**

*Made by Senior Software Engineers: Ahmed Essam & Momen Hussein*
