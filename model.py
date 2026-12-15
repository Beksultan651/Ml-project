"""Деректерді тазалау және ортақ жіктеу pipeline-ы."""

import re
import unicodedata
from pathlib import Path

import pandas as pd
from sklearn.dummy import DummyClassifier
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.linear_model import LogisticRegression
from sklearn.model_selection import StratifiedKFold, cross_val_score
from sklearn.naive_bayes import MultinomialNB
from sklearn.pipeline import Pipeline

ROOT = Path(__file__).resolve().parent
DATA_PATH = ROOT / "data" / "bug_reports.csv"
LABELS = {"ui": "Интерфейс", "server": "Сервер", "database": "Дерекқор"}
COLUMNS = ["id", "split", "text", "label"]


def normalize(text: str) -> str:
    return re.sub(r"\s+", " ", unicodedata.normalize("NFKC", text).casefold()).strip()


def load_data(path: Path = DATA_PATH) -> tuple[pd.DataFrame, dict]:
    raw = pd.read_csv(path, dtype=str)
    missing_columns = set(COLUMNS) - set(raw.columns)
    if missing_columns:
        raise ValueError(f"Missing CSV columns: {', '.join(sorted(missing_columns))}")

    data = raw[COLUMNS].apply(lambda column: column.str.strip().replace("", pd.NA))
    missing_by_column = data.isna().sum().to_dict()
    data = data.dropna(subset=COLUMNS).copy()
    incomplete_rows = len(raw) - len(data)
    data["split"] = data["split"].str.lower()
    data["label"] = data["label"].str.lower()
    data["normalized"] = data["text"].map(normalize)

    if data["id"].duplicated().any():
        raise ValueError("Each report must have a unique ID.")
    if set(data["split"]) != {"train", "test"} or not set(data["label"]) <= LABELS.keys():
        raise ValueError("Use train/test splits and labels ui, server, or database.")
    if data.groupby("normalized")["split"].nunique().gt(1).any():
        raise ValueError("A normalized report appears in both train and test.")
    if data.groupby("normalized")["label"].nunique().gt(1).any():
        raise ValueError("Identical normalized reports have conflicting labels.")

    duplicates = int(data.duplicated("normalized").sum())
    data = data.drop_duplicates("normalized").reset_index(drop=True)
    train_counts = data.loc[data["split"] == "train", "label"].value_counts()
    test_labels = set(data.loc[data["split"] == "test", "label"])
    if test_labels != set(LABELS) or train_counts.reindex(LABELS, fill_value=0).min() < 5:
        raise ValueError("Every label needs at least five training rows and one test row.")

    audit = {
        "raw_rows": len(raw),
        "clean_rows": len(data),
        "missing_by_column": missing_by_column,
        "incomplete_rows_dropped": incomplete_rows,
        "duplicates_removed": duplicates,
        "exact_train_test_overlap": 0,
    }
    return data, audit


def build_models() -> dict[str, Pipeline]:
    candidates = {
        "Baseline": DummyClassifier(strategy="most_frequent"),
        "Logistic Regression": LogisticRegression(max_iter=1000, random_state=42),
        "Multinomial Naive Bayes": MultinomialNB(alpha=0.5),
    }
    return {
        name: Pipeline([
            ("tfidf", TfidfVectorizer(preprocessor=normalize, ngram_range=(1, 2))),
            ("classifier", classifier),
        ])
        for name, classifier in candidates.items()
    }


def select_model(train: pd.DataFrame, models: dict[str, Pipeline]) -> tuple[str, dict[str, float]]:
    cv = StratifiedKFold(n_splits=5, shuffle=True, random_state=42)
    scores = {
        name: float(cross_val_score(
            model, train["text"], train["label"], cv=cv, scoring="f1_macro",
        ).mean())
        for name, model in models.items()
    }
    selected = max(
        ("Logistic Regression", "Multinomial Naive Bayes"), key=scores.__getitem__,
    )
    return selected, scores
